import {
  ArrowRight,
  Calendar,
  Check,
  Copy,
  FileText,
  Link2,
  Plus,
  Video,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { DashboardLayout } from '../components/DashboardLayout.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, Dialog, Input, Label, Switch } from '../components/ui/Primitives.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import api from '../services/api.js';

function extractMeetingCode(raw = '') {
  const trimmed = raw.trim();
  const match = trimmed.match(/VM-[A-Z0-9]{4}-[A-Z0-9]{3}/i);
  if (match) return match[0].toUpperCase();
  const parts = trimmed.split('/').filter(Boolean);
  return (parts[parts.length - 1] || trimmed).toUpperCase();
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [joinInput, setJoinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [speechLanguage, setSpeechLanguage] = useState(user?.preferredLanguage || 'en-US');
  const [aiAssistantEnabled, setAiAssistantEnabled] = useState(true);
  const [aiAutoApprove, setAiAutoApprove] = useState(false);
  const [creating, setCreating] = useState(false);

  const fetchMeetings = useCallback(async () => {
    try {
      const { data } = await api.get('/meetings');
      setMeetings(data.meetings || []);
    } catch {
      toast.error('Failed to load your classes');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMeetings();
  }, [fetchMeetings]);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleCreateMeeting = async (e, startImmediately = true) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a lecture title');
      return;
    }
    setCreating(true);
    try {
      const { data } = await api.post('/meetings', {
        title,
        subject: subject || 'General Education',
        description,
        scheduledAt: startImmediately ? null : scheduledAt || null,
        speechLanguage,
        aiAssistantEnabled,
        aiAutoApprove,
        startImmediately,
      });
      toast.success(
        startImmediately
          ? `Class ${data.meeting.meetingId} is live`
          : `Scheduled class ${data.meeting.meetingId}`
      );
      setCreateOpen(false);
      setTitle('');
      setSubject('');
      setDescription('');
      setScheduledAt('');
      if (startImmediately) {
        navigate(`/room/${data.meeting.meetingId}`);
      } else {
        fetchMeetings();
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not create class');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = async (e) => {
    e.preventDefault();
    const code = extractMeetingCode(joinInput);
    if (!code) {
      toast.error('Enter a Meeting ID or join link');
      return;
    }
    setJoining(true);
    try {
      await api.post(`/meetings/${code}/join`);
      navigate(`/room/${code}`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Unable to join meeting');
    } finally {
      setJoining(false);
    }
  };

  const handleCopyLink = (meetingId) => {
    const link = `${window.location.origin}/room/${meetingId}`;
    navigator.clipboard?.writeText(link);
    setCopiedId(meetingId);
    toast.success('Joining link copied to clipboard');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const upcomingAndLive = meetings.filter(
    (m) => m.status === 'live' || m.status === 'scheduled'
  );
  const recentEnded = meetings.filter((m) => m.status === 'ended').slice(0, 6);

  return (
    <DashboardLayout
      breadcrumb="Dashboard"
      primaryAction={
        user?.role === 'teacher' ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Meeting
          </Button>
        ) : null
      }
    >
      <div className="space-y-8">
        {/* Welcome Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              Welcome back, {user?.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {user?.role === 'teacher'
                ? 'Launch an AI-assisted live lecture or manage upcoming classes.'
                : 'Enter a Meeting ID to join a live classroom or review past lecture notes.'}
            </p>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            <span>{upcomingAndLive.length} Active or Scheduled</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>{meetings.filter((m) => m.status === 'ended').length} Completed</span>
          </div>
        </div>

        {/* Action Cards: Start/Create vs Join */}
        <div className="grid md:grid-cols-2 gap-6">
          <Card className="p-6 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {user?.role === 'teacher' ? 'Host a Live Classroom' : 'Educator Studio'}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {user?.role === 'teacher'
                  ? 'Start an instant video session with live speech recognition and automatic diagram discovery.'
                  : 'Teacher accounts can host sessions. You can switch your role in Profile Settings anytime.'}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {user?.role === 'teacher' ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Video className="h-4 w-4" />
                  Create Meeting
                </Button>
              ) : (
                <Link to="/settings">
                  <Button variant="outline">Manage Role in Settings</Button>
                </Link>
              )}
              <Link to="/history">
                <Button variant="ghost">Browse History</Button>
              </Link>
            </div>
          </Card>

          <Card className="p-6 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Join a Class
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Paste a Meeting ID (for example <span className="font-mono text-slate-700">VM-4829-X7A</span>) or full invite URL.
              </p>
            </div>
            <form onSubmit={handleJoinSubmit} className="mt-6 flex items-center gap-2.5">
              <Input
                placeholder="Enter Meeting ID or invite link"
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value)}
                className="font-mono"
              />
              <Button type="submit" disabled={joining}>
                {joining ? 'Joining...' : 'Join'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          </Card>
        </div>

        {/* Upcoming & Live Meetings */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Upcoming & Live Meetings
            </h2>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-xl border border-slate-200 bg-white animate-pulse"
                />
              ))}
            </div>
          ) : upcomingAndLive.length === 0 ? (
            <Card className="p-6 sm:p-8 grid md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-4 rounded-lg overflow-hidden border border-slate-200">
                <img
                  src="/src/assets/images/empty_lecture_desk_1796538747723.jpg"
                  alt="Minimalist educator desk ready for an upcoming lecture"
                  className="w-full h-44 object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className="md:col-span-8 space-y-3">
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  No active or upcoming lectures
                </h3>
                <p className="text-sm text-slate-500 max-w-xl">
                  {user?.role === 'teacher'
                    ? 'Create your first classroom to generate a shareable Meeting ID and test real-time AI visual diagram suggestions.'
                    : 'Ask your teacher for a Meeting ID or invite link to join a live session.'}
                </p>
                {user?.role === 'teacher' && (
                  <Button onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Start First Lecture
                  </Button>
                )}
              </div>
            </Card>
          ) : (
            <Card className="divide-y divide-slate-200 overflow-hidden">
              {upcomingAndLive.map((m) => (
                <div
                  key={m.meetingId}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-semibold text-slate-900 truncate">
                        {m.title}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span
                        className={
                          m.status === 'live'
                            ? 'font-medium text-emerald-700'
                            : 'font-medium text-amber-700'
                        }
                      >
                        {m.status === 'live' ? '● Live Now' : 'Scheduled'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-700">{m.meetingId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>Host: {m.hostName}</span>
                      {m.scheduledAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(m.scheduledAt).toLocaleString()}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyLink(m.meetingId)}
                    >
                      {copiedId === m.meetingId ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy Link
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => navigate(`/room/${m.meetingId}`)}
                    >
                      <Video className="h-3.5 w-3.5" />
                      Enter Room
                    </Button>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>

        {/* Recent Completed Meetings */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Recent Completed Classes
            </h2>
            <Link
              to="/history"
              className="text-sm font-medium text-blue-600 hover:underline"
            >
              View full history
            </Link>
          </div>

          {recentEnded.length === 0 ? (
            <Card className="p-6 text-sm text-slate-500">
              Completed lectures, saved transcripts, AI summaries, and review quizzes will appear here once a session finishes.
            </Card>
          ) : (
            <Card className="divide-y divide-slate-200 overflow-hidden">
              {recentEnded.map((m) => (
                <div
                  key={m.meetingId}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium text-slate-900 truncate">{m.title}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span className="font-mono">{m.meetingId}</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.topicCount || 0} Topics</span>
                      <span aria-hidden="true">·</span>
                      <span>{m.approvedVisualCount || 0} Visuals</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(m.endedAt || m.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Link to={`/meetings/${m.meetingId}/notes`}>
                      <Button variant="outline" size="sm">
                        <FileText className="h-3.5 w-3.5" />
                        Notes & Quiz
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </section>
      </div>

      {/* Create Meeting Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a New Classroom"
        description="Configure your lecture room and AI Smart Visual Assistant preferences."
      >
        <form onSubmit={(e) => handleCreateMeeting(e, true)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="m-title">Lecture Title</Label>
            <Input
              id="m-title"
              required
              placeholder="e.g. Human Cardiovascular System"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="m-subject">Subject</Label>
              <Input
                id="m-subject"
                placeholder="e.g. Biology 101"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="m-lang">Speech Language</Label>
              <select
                id="m-lang"
                value={speechLanguage}
                onChange={(e) => setSpeechLanguage(e.target.value)}
                className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="en-US">English (en-US)</option>
                <option value="hi-IN">Hindi (hi-IN)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-desc">Description (optional)</Label>
            <Input
              id="m-desc"
              placeholder="Topics covered in this session..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="m-sched">Schedule For Later (optional)</Label>
            <Input
              id="m-sched"
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
            />
          </div>

          <div className="pt-2 space-y-3 border-t border-slate-200">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Enable AI Visual Assistant
                </p>
                <p className="text-xs text-slate-500">
                  Listen to teacher speech and automatically retrieve educational diagrams.
                </p>
              </div>
              <Switch
                checked={aiAssistantEnabled}
                onCheckedChange={setAiAssistantEnabled}
                label="Enable AI Visual Assistant"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Auto-Display Top Diagram to Students
                </p>
                <p className="text-xs text-slate-500">
                  Otherwise, diagrams stay in review queue until teacher approves.
                </p>
              </div>
              <Switch
                checked={aiAutoApprove}
                onCheckedChange={setAiAutoApprove}
                label="Auto display diagrams"
              />
            </div>
          </div>

          <div className="pt-3 flex flex-wrap items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            {scheduledAt && (
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={(e) => handleCreateMeeting(e, false)}
              >
                <Link2 className="h-4 w-4" />
                Schedule & Get Link
              </Button>
            )}
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Start Class Now'}
            </Button>
          </div>
        </form>
      </Dialog>
    </DashboardLayout>
  );
}
