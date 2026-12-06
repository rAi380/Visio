import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { DashboardLayout } from '../components/DashboardLayout.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Primitives.jsx';
import api from '../services/api.js';

export default function MeetingNotesPage() {
  const { meetingId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState('summary');
  const [answers, setAnswers] = useState({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  const loadDetails = useCallback(async () => {
    try {
      const res = await api.get(`/meetings/${meetingId}`);
      setData(res.data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not load lecture notes');
    } finally {
      setLoading(false);
    }
  }, [meetingId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleGenerateSummary = async () => {
    setGenerating(true);
    try {
      const res = await api.post(`/meetings/${meetingId}/summary`);
      setData((prev) => ({ ...prev, summary: res.data.summary }));
      setQuizSubmitted(false);
      setAnswers({});
      toast.success('AI Lecture Summary & Quiz generated');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to generate summary');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadNotes = async () => {
    try {
      const res = await api.get(`/meetings/${meetingId}/notes/download`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `VisioMeet_${meetingId}_Notes.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download lecture notes');
    }
  };

  if (loading) {
    return (
      <DashboardLayout breadcrumb={`Notes / ${meetingId}`}>
        <div className="space-y-4">
          <div className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
          <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
        </div>
      </DashboardLayout>
    );
  }

  if (!data?.meeting) {
    return (
      <DashboardLayout breadcrumb="Not Found">
        <Card className="p-8 text-center">
          <p className="text-slate-900 font-medium">Lecture not found</p>
          <Link to="/history" className="mt-4 inline-block text-sm text-blue-600 hover:underline">
            Return to Meeting History
          </Link>
        </Card>
      </DashboardLayout>
    );
  }

  const { meeting, transcripts, detectedTopics, visualResources, summary } = data;
  const approvedVisuals = (visualResources || []).filter((v) => v.status === 'approved');
  const quiz = summary?.quizQuestions || [];

  const quizScore = quiz.reduce(
    (acc, q, idx) => (answers[idx] === q.correctIndex ? acc + 1 : acc),
    0
  );

  return (
    <DashboardLayout
      breadcrumb={`History / ${meeting.meetingId}`}
      primaryAction={
        <Button size="sm" variant="outline" onClick={handleDownloadNotes}>
          <Download className="h-4 w-4" />
          Download Notes
        </Button>
      }
    >
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <Link
              to="/history"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to History
            </Link>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              {meeting.title}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
              <span className="font-mono text-slate-700">{meeting.meetingId}</span>
              <span aria-hidden="true">·</span>
              <span>{meeting.subject}</span>
              <span aria-hidden="true">·</span>
              <span>Educator: {meeting.hostName}</span>
              <span aria-hidden="true">·</span>
              <span>{transcripts.length} Transcript Segments</span>
              <span aria-hidden="true">·</span>
              <span>{detectedTopics.length} Topics</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button onClick={handleGenerateSummary} disabled={generating}>
              <RefreshCw className={`h-4 w-4 ${generating ? 'animate-spin' : ''}`} />
              {summary ? 'Regenerate AI Summary & Quiz' : 'Generate AI Summary & Quiz'}
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {[
            { id: 'summary', label: 'Summary & Topics' },
            { id: 'quiz', label: `Review Quiz (${quiz.length})` },
            { id: 'visuals', label: `Visuals (${approvedVisuals.length})` },
            { id: 'transcript', label: `Transcript (${transcripts.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Summary & Topics Tab */}
        {activeTab === 'summary' && (
          <div className="space-y-6">
            {!summary ? (
              <Card className="p-8 text-center space-y-3">
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  No AI summary generated yet
                </h2>
                <p className="text-sm text-slate-500 max-w-lg mx-auto">
                  Click the button above to extract key concepts, generate structured study notes, and build a 5-question comprehension quiz from this lecture.
                </p>
                <Button onClick={handleGenerateSummary} disabled={generating}>
                  {generating ? 'Generating...' : 'Generate Summary & Quiz'}
                </Button>
              </Card>
            ) : (
              <>
                <Card className="p-6 space-y-3">
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Lecture Overview
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-700">
                    {summary.overview}
                  </p>
                </Card>

                {summary.keyTakeaways?.length > 0 && (
                  <Card className="p-6 space-y-3">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Key Takeaways
                    </h2>
                    <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                      {summary.keyTakeaways.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </Card>
                )}

                {summary.importantTopics?.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="font-display text-lg font-semibold text-slate-900">
                      Important Topics Covered
                    </h2>
                    <div className="grid md:grid-cols-2 gap-4">
                      {summary.importantTopics.map((topic, i) => (
                        <Card key={i} className="p-5 space-y-2">
                          <h3 className="font-semibold text-slate-900">{topic.topic}</h3>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {topic.summary}
                          </p>
                          {topic.keyTerms?.length > 0 && (
                            <p className="text-xs text-slate-500 pt-1">
                              Key Terms: {topic.keyTerms.join(' · ')}
                            </p>
                          )}
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Quiz Tab */}
        {activeTab === 'quiz' && (
          <div className="space-y-4">
            {quiz.length === 0 ? (
              <Card className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  Generate the lecture summary to unlock AI comprehension quiz questions.
                </p>
                <Button onClick={handleGenerateSummary} disabled={generating}>
                  Generate Quiz
                </Button>
              </Card>
            ) : (
              <>
                {quizSubmitted && (
                  <Card className="p-5 flex items-center justify-between bg-blue-50/70 border-blue-200">
                    <div>
                      <p className="font-semibold text-slate-900">
                        Quiz Score: <span className="font-mono tabular-nums">{quizScore} / {quiz.length}</span>
                      </p>
                      <p className="text-xs text-slate-600">
                        Review explanations below for each question.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setAnswers({});
                        setQuizSubmitted(false);
                      }}
                    >
                      Retake Quiz
                    </Button>
                  </Card>
                )}

                {quiz.map((q, qIdx) => (
                  <Card key={qIdx} className="p-6 space-y-3">
                    <p className="font-medium text-slate-900">
                      <span className="font-mono text-slate-500 mr-2">{qIdx + 1}.</span>
                      {q.question}
                    </p>
                    <div className="space-y-2">
                      {q.options.map((opt, optIdx) => {
                        const selected = answers[qIdx] === optIdx;
                        const isCorrect = q.correctIndex === optIdx;
                        let styleClass =
                          'border-slate-200 bg-white hover:bg-slate-50 text-slate-800';
                        if (quizSubmitted) {
                          if (isCorrect) {
                            styleClass =
                              'border-emerald-600 bg-emerald-50 text-emerald-950';
                          } else if (selected && !isCorrect) {
                            styleClass = 'border-red-500 bg-red-50 text-red-950';
                          }
                        } else if (selected) {
                          styleClass = 'border-blue-600 bg-blue-50 text-blue-950';
                        }

                        return (
                          <button
                            key={optIdx}
                            type="button"
                            disabled={quizSubmitted}
                            onClick={() =>
                              setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                            }
                            className={`w-full text-left px-4 py-2.5 rounded-lg border text-sm flex items-center justify-between transition-colors cursor-pointer ${styleClass}`}
                          >
                            <span>
                              <span className="font-mono mr-2 text-xs opacity-70">
                                {String.fromCharCode(65 + optIdx)}.
                              </span>
                              {opt}
                            </span>
                            {quizSubmitted && isCorrect && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                            )}
                            {quizSubmitted && selected && !isCorrect && (
                              <XCircle className="h-4 w-4 text-red-600 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {quizSubmitted && q.explanation && (
                      <p className="text-xs text-slate-600 pt-1">
                        Explanation: {q.explanation}
                      </p>
                    )}
                  </Card>
                ))}

                {!quizSubmitted && (
                  <Button
                    onClick={() => setQuizSubmitted(true)}
                    disabled={Object.keys(answers).length < quiz.length}
                  >
                    Submit Quiz Answers
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {/* Visuals Archive Tab */}
        {activeTab === 'visuals' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {approvedVisuals.length === 0 ? (
              <Card className="p-8 text-center sm:col-span-2 lg:col-span-3 text-sm text-slate-500">
                No approved visual diagrams were shared during this session.
              </Card>
            ) : (
              approvedVisuals.map((v) => (
                <Card key={v._id} className="overflow-hidden flex flex-col">
                  <div className="h-48 bg-slate-100 flex items-center justify-center overflow-hidden">
                    <img
                      src={v.imageUrl}
                      alt={v.title}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-xs text-blue-700 font-medium">{v.topic}</p>
                      <h3 className="text-sm font-semibold text-slate-900 line-clamp-2 mt-0.5">
                        {v.title}
                      </h3>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="truncate">{v.attribution}</span>
                      {v.sourcePageUrl && (
                        <a
                          href={v.sourcePageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </Card>
              ))
            )}
          </div>
        )}

        {/* Transcript Tab */}
        {activeTab === 'transcript' && (
          <Card className="divide-y divide-slate-200">
            {transcripts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No speech transcript was recorded for this meeting.
              </div>
            ) : (
              transcripts.map((t) => (
                <div key={t._id} className="p-4 flex items-start gap-4">
                  <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0 pt-0.5">
                    {new Date(t.timestamp).toLocaleTimeString()}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700">
                      {t.speakerName}
                    </p>
                    <p className="text-sm text-slate-900 mt-0.5">{t.text}</p>
                  </div>
                </div>
              ))
            )}
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
