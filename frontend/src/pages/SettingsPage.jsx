import { Camera, Save, Shuffle } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { DashboardLayout } from '../components/DashboardLayout.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, Input, Label } from '../components/ui/Primitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  generateRandomAvatarUrl,
  resizeImageFileToDataUrl,
} from '../utils/avatar.js';

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [role, setRole] = useState(user?.role || 'student');
  const [department, setDepartment] = useState(user?.department || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [preferredLanguage, setPreferredLanguage] = useState(
    user?.preferredLanguage || 'en-US'
  );
  const [avatarUrl, setAvatarUrl] = useState(
    user?.avatarUrl || generateRandomAvatarUrl(user?.name)
  );
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file');
      return;
    }
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 256);
      setAvatarUrl(dataUrl);
    } catch (err) {
      toast.error(err.message || 'Could not process image');
    } finally {
      e.target.value = '';
    }
  };

  const handleRandomizeAvatar = () => {
    setAvatarUrl(generateRandomAvatarUrl(name || user?.name));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({
        name,
        role,
        department,
        bio,
        preferredLanguage,
        avatarUrl,
      });
      toast.success('Profile settings updated');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout breadcrumb="Profile Settings">
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Profile Settings
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage your classroom role, department, and default speech recognition language.
          </p>
        </div>

        <Card className="p-6">
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-100">
              <img
                src={avatarUrl}
                alt={name || 'Profile avatar'}
                className="h-20 w-20 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
              />
              <div className="space-y-2">
                <p className="text-sm font-medium text-slate-900">Profile Picture</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Upload Photo
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRandomizeAvatar}
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    Random Avatar
                  </Button>
                </div>
                <p className="text-xs text-slate-500">
                  Upload a square photo or generate a random avatar.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-email">Email</Label>
              <Input id="p-email" value={user?.email || ''} disabled />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-name">Full Name</Label>
              <Input
                id="p-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="p-role">Role</Label>
                <select
                  id="p-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="teacher">Teacher (Host & AI Controls)</option>
                  <option value="student">Student (Participant)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="p-lang">Preferred Speech Language</Label>
                <select
                  id="p-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="en-US">English (en-US)</option>
                  <option value="hi-IN">Hindi (hi-IN)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-dept">Subject / Department</Label>
              <Input
                id="p-dept"
                placeholder="e.g. Physics, Computer Science, Medicine"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-bio">Short Bio</Label>
              <textarea
                id="p-bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell students or colleagues about your courses..."
                className="flex w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <Button type="submit" disabled={saving}>
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </DashboardLayout>
  );
}
