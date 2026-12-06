import bcrypt from 'bcryptjs';
import { getIceServers } from '../config/env.js';
import { isDeepgramConfigured } from '../services/deepgramService.js';
import { isGeminiConfigured } from '../services/geminiService.js';
import {
  clearAuthCookie,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth.js';
import { User } from '../models/index.js';
import { generateRandomAvatarUrl } from '../utils/avatar.js';
import { cleanString, isValidEmail } from '../utils/sanitize.js';

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash: _removed, ...rest } = user;
  if (!rest.avatarUrl) {
    rest.avatarUrl = generateRandomAvatarUrl(rest.name);
  }
  return rest;
}

export async function register(req, res) {
  try {
    const name = cleanString(req.body?.name, 80);
    const email = cleanString(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');
    const role = req.body?.role === 'teacher' ? 'teacher' : 'student';
    const department = cleanString(req.body?.department, 100);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
      department,
      bio: '',
      preferredLanguage: 'en-US',
      avatarUrl: generateRandomAvatarUrl(name),
    });

    const token = signAuthToken(user);
    setAuthCookie(req, res, token);

    return res.status(201).json({
      user: sanitizeUser(user),
      token,
    });
  } catch (err) {
    console.error('[Auth] Register error:', err);
    return res.status(500).json({ error: 'Unable to create account right now.' });
  }
}

export async function login(req, res) {
  try {
    const email = cleanString(req.body?.email, 120).toLowerCase();
    const password = String(req.body?.password || '');

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signAuthToken(user);
    setAuthCookie(req, res, token);

    return res.json({
      user: sanitizeUser(user),
      token,
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    return res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
}

export async function logout(req, res) {
  clearAuthCookie(req, res);
  return res.json({ ok: true });
}

export async function getMe(req, res) {
  return res.json({
    user: req.user,
    capabilities: {
      geminiConfigured: isGeminiConfigured(),
      deepgramConfigured: isDeepgramConfigured(),
      iceServers: getIceServers(),
    },
  });
}

export async function updateProfile(req, res) {
  try {
    const updates = {};
    if (typeof req.body?.name === 'string') {
      const name = cleanString(req.body.name, 80);
      if (name.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters.' });
      }
      updates.name = name;
    }
    if (typeof req.body?.department === 'string') {
      updates.department = cleanString(req.body.department, 100);
    }
    if (typeof req.body?.bio === 'string') {
      updates.bio = cleanString(req.body.bio, 400);
    }
    if (req.body?.preferredLanguage === 'en-US' || req.body?.preferredLanguage === 'hi-IN') {
      updates.preferredLanguage = req.body.preferredLanguage;
    }
    if (req.body?.role === 'teacher' || req.body?.role === 'student') {
      updates.role = req.body.role;
    }
    if (typeof req.body?.avatarUrl === 'string') {
      const rawAvatar = req.body.avatarUrl.trim();
      if (!rawAvatar) {
        updates.avatarUrl = generateRandomAvatarUrl(updates.name || req.user.name);
      } else if (
        (rawAvatar.startsWith('data:image/') || /^https?:\/\//i.test(rawAvatar)) &&
        rawAvatar.length <= 500000
      ) {
        updates.avatarUrl = rawAvatar;
      } else {
        return res.status(400).json({ error: 'Invalid profile picture format or size.' });
      }
    }

    const updated = await User.findByIdAndUpdate(req.user._id, updates, { new: true });
    return res.json({ user: sanitizeUser(updated) });
  } catch (err) {
    console.error('[Auth] Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
}
