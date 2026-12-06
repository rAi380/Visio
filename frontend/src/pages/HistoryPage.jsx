import { FileText, Search, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { DashboardLayout } from '../components/DashboardLayout.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, Input } from '../components/ui/Primitives.jsx';
import api from '../services/api.js';

export default function HistoryPage() {
  const [meetings, setMeetings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (query.trim()) params.q = query.trim();
      if (statusFilter !== 'all') params.status = statusFilter;
      const { data } = await api.get('/meetings', { params });
      setMeetings(data.meetings || []);
    } catch {
      toast.error('Failed to load meeting history');
    } finally {
      setLoading(false);
    }
  }, [query, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(fetchHistory, 180);
    return () => clearTimeout(timer);
  }, [fetchHistory]);

  return (
    <DashboardLayout breadcrumb="Meeting History">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              Meeting History
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Search past lectures, transcripts, detected topics, and study quizzes.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              placeholder="Search by title, subject, host, or Meeting ID..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
            {[
              { id: 'all', label: 'All' },
              { id: 'live', label: 'Live' },
              { id: 'scheduled', label: 'Upcoming' },
              { id: 'ended', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-16 rounded-xl border border-slate-200 bg-white animate-pulse"
              />
            ))}
          </div>
        ) : meetings.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm font-medium text-slate-900">No matching classes found</p>
            <p className="mt-1 text-sm text-slate-500">
              Try adjusting your search query or status filter.
            </p>
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Class & Meeting ID</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Topics</th>
                    <th className="py-3 px-4 text-right">Visuals</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {meetings.map((m) => (
                    <tr key={m.meetingId} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900">{m.title}</p>
                        <p className="text-xs font-mono text-slate-500">{m.meetingId}</p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">{m.subject}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={
                            m.status === 'live'
                              ? 'text-xs font-medium text-emerald-700'
                              : m.status === 'scheduled'
                              ? 'text-xs font-medium text-amber-700'
                              : 'text-xs font-medium text-slate-600'
                          }
                        >
                          {m.status === 'live'
                            ? '● Live'
                            : m.status === 'scheduled'
                            ? 'Scheduled'
                            : 'Completed'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {m.topicCount || 0}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                        {m.approvedVisualCount || 0}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(m.startedAt || m.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {m.status !== 'ended' && (
                            <Link to={`/room/${m.meetingId}`}>
                              <Button size="sm" variant="default">
                                <Video className="h-3.5 w-3.5" />
                                Join
                              </Button>
                            </Link>
                          )}
                          <Link to={`/meetings/${m.meetingId}/notes`}>
                            <Button size="sm" variant="outline">
                              <FileText className="h-3.5 w-3.5" />
                              Notes
                            </Button>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
