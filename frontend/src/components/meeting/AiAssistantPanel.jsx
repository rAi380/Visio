import {
  Check,
  ExternalLink,
  EyeOff,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Send,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import api from '../../services/api.js';
import { Switch } from '../ui/Primitives.jsx';

export function AiAssistantPanel({
  meetingId,
  isHost,
  aiEnabled,
  aiAutoApprove,
  speechLanguage,
  transcripts,
  interimText,
  detectedTopics,
  visualResources,
  pinnedVisual,
  aiError,
  speechState,
  onToggleAiEnabled,
  onToggleAutoApprove,
  onChangeLanguage,
  onOpenPreview,
}) {
  const [manualQuery, setManualQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [lectureInput, setLectureInput] = useState('');
  const [busyVisualId, setBusyVisualId] = useState(null);
  const transcriptEndRef = useRef(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts.length, interimText]);

  const currentTopic = detectedTopics[0] || null;

  const handleManualSearch = async (e) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    setSearching(true);
    try {
      await api.post(`/ai/meetings/${meetingId}/search`, {
        query: manualQuery.trim(),
        topicLabel: manualQuery.trim(),
      });
      setManualQuery('');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleLectureSubmit = async (e) => {
    e.preventDefault();
    if (!lectureInput.trim()) return;
    const text = lectureInput.trim();
    setLectureInput('');
    await speechState.submitManualSpeech(text);
  };

  const handleVisualAction = async (visualId, payload) => {
    setBusyVisualId(visualId);
    try {
      await api.patch(`/ai/meetings/${meetingId}/visuals/${visualId}`, payload);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Action failed');
    } finally {
      setBusyVisualId(null);
    }
  };

  const handleReplaceVisual = async (visualId) => {
    setBusyVisualId(visualId);
    try {
      await api.post(`/ai/meetings/${meetingId}/visuals/${visualId}/replace`);
    } catch (err) {
      toast.error(err.response?.data?.error || 'No replacement diagram found');
    } finally {
      setBusyVisualId(null);
    }
  };

  return (
    <div className="flex flex-col h-full text-slate-100">
      {/* Host Controls Header */}
      {isHost && (
        <div className="p-4 border-b border-slate-800 space-y-3 bg-slate-900/60">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">
                AI Visual Assistant
              </p>
              <p className="text-[11px] text-slate-400">
                {aiEnabled ? 'Active on teacher audio' : 'Assistant paused'}
              </p>
            </div>
            <Switch
              checked={aiEnabled}
              onCheckedChange={onToggleAiEnabled}
              label="Toggle AI Visual Assistant"
            />
          </div>

          {aiEnabled && (
            <>
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={
                    speechState.listening
                      ? speechState.stopListening
                      : speechState.startListening
                  }
                  className={`flex-1 h-9 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    speechState.listening
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-blue-600 hover:bg-blue-700 text-white'
                  }`}
                >
                  {speechState.listening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" />
                      Stop Listening ({speechState.engineMode})
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" />
                      Listen to Lecture Speech
                    </>
                  )}
                </button>

                <select
                  value={speechLanguage}
                  onChange={(e) => onChangeLanguage(e.target.value)}
                  className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  aria-label="Speech recognition language"
                >
                  <option value="en-US">English</option>
                  <option value="hi-IN">Hindi</option>
                </select>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                <span>Auto-broadcast top diagram to students</span>
                <Switch
                  checked={aiAutoApprove}
                  onCheckedChange={onToggleAutoApprove}
                  label="Auto broadcast diagrams"
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-5">
        {/* Current Detected Topic */}
        <section className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-300">Current Detected Topic</span>
            {currentTopic && (
              <span className="font-mono tabular-nums text-emerald-400">
                {Math.round((currentTopic.confidence || 0) * 100)}% confidence
              </span>
            )}
          </div>

          {currentTopic ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900 p-3.5 space-y-2">
              <div>
                <h3 className="font-display text-sm font-semibold text-white">
                  {currentTopic.topic}
                </h3>
                <p className="text-xs text-blue-400">{currentTopic.concept}</p>
              </div>
              {currentTopic.keyPoints?.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                  {currentTopic.keyPoints.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              )}
              <p className="text-[11px] font-mono text-slate-500 truncate">
                Query: {currentTopic.searchQuery}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3.5 text-xs text-slate-400">
              {isHost
                ? 'Start speaking or enter a lecture sentence below to detect topics automatically.'
                : 'Waiting for the teacher to cover a visualizable concept.'}
            </div>
          )}
        </section>

        {aiError && (
          <div className="rounded-lg border border-amber-700/60 bg-amber-950/40 p-3 text-xs text-amber-200">
            {aiError}
          </div>
        )}

        {/* Teacher Manual Phrase & Diagram Search */}
        {isHost && (
          <section className="space-y-2.5">
            <form onSubmit={handleLectureSubmit} className="flex gap-1.5">
              <input
                type="text"
                value={lectureInput}
                onChange={(e) => setLectureInput(e.target.value)}
                placeholder="Speak or type lecture sentence..."
                className="flex-1 h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={speechState.submitting}
                title="Analyze lecture text"
                className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {speechState.submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                Analyze
              </button>
            </form>

            <form onSubmit={handleManualSearch} className="flex gap-1.5">
              <input
                type="text"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Direct diagram search (e.g. photosynthesis)..."
                className="flex-1 h-9 rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                disabled={searching}
                className="h-9 px-3 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Find
              </button>
            </form>
          </section>
        )}

        {/* Suggested & Approved Visual Resources */}
        <section className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">
              {isHost ? 'Visual Diagrams & Suggestions' : 'Shared Class Diagrams'}
            </span>
            <span className="font-mono tabular-nums text-slate-500">
              {visualResources.length}
            </span>
          </div>

          {visualResources.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400 text-center">
              Relevant Wikimedia Commons and open educational diagrams will appear here automatically.
            </div>
          ) : (
            <div className="space-y-3">
              {visualResources.map((v) => {
                const isPinned = pinnedVisual?._id === v._id || v.isPinnedToStage;
                const isBusy = busyVisualId === v._id;

                return (
                  <div
                    key={v._id}
                    className="rounded-lg border border-slate-800 bg-slate-900 overflow-hidden"
                  >
                    <div className="relative h-44 bg-slate-950 flex items-center justify-center overflow-hidden group">
                      <img
                        src={v.thumbUrl || v.imageUrl}
                        alt={v.title}
                        className="w-full h-full object-contain p-1"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenPreview(v)}
                        title="Enlarge diagram"
                        className="absolute top-2 right-2 p-1.5 rounded-md bg-slate-900/80 text-slate-200 hover:bg-slate-800 opacity-90 group-hover:opacity-100 cursor-pointer"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-blue-400 font-medium truncate">
                          {v.topic}
                        </span>
                        <span
                          className={
                            v.status === 'approved'
                              ? 'text-emerald-400 font-medium shrink-0'
                              : 'text-amber-400 font-medium shrink-0'
                          }
                        >
                          {v.status === 'approved' ? 'Visible to Class' : 'Pending Review'}
                        </span>
                      </div>

                      <p className="text-xs font-medium text-white line-clamp-2">
                        {v.title}
                      </p>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="truncate" title={`${v.attribution} (${v.license})`}>
                          {v.attribution} · {v.license}
                        </span>
                        {v.sourcePageUrl && (
                          <a
                            href={v.sourcePageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-400 hover:underline shrink-0 inline-flex items-center gap-0.5"
                          >
                            Source <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>

                      {isHost && (
                        <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-1.5">
                          {v.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleVisualAction(v._id, { status: 'approved' })
                              }
                              className="flex-1 h-8 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleVisualAction(v._id, { isPinnedToStage: !isPinned })
                            }
                            className={`h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                              isPinned
                                ? 'bg-blue-600 text-white hover:bg-blue-700'
                                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                            }`}
                          >
                            {isPinned ? (
                              <>
                                <PinOff className="h-3.5 w-3.5" />
                                Unpin
                              </>
                            ) : (
                              <>
                                <Pin className="h-3.5 w-3.5" />
                                Pin Stage
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReplaceVisual(v._id)}
                            title="Replace with another diagram"
                            className="h-8 px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleVisualAction(v._id, { status: 'dismissed' })
                            }
                            title="Dismiss visual"
                            className="h-8 px-2.5 rounded-md bg-slate-800 hover:bg-red-900/70 text-slate-300 hover:text-red-200 text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Rolling Transcript */}
        <section className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-300">Live Transcript</span>
            <span className="font-mono tabular-nums text-slate-500">
              {transcripts.length} lines
            </span>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 max-h-56 overflow-y-auto custom-scrollbar space-y-2.5 text-xs">
            {transcripts.length === 0 && !interimText ? (
              <p className="text-slate-500">Transcript stream will appear here...</p>
            ) : (
              transcripts.map((t) => (
                <div key={t._id || t.timestamp} className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-medium text-slate-400">{t.speakerName}</span>
                    <span className="font-mono tabular-nums">
                      {new Date(t.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-slate-200 leading-relaxed">{t.text}</p>
                </div>
              ))
            )}
            {interimText && (
              <p className="text-blue-300 italic">{interimText}...</p>
            )}
            <div ref={transcriptEndRef} />
          </div>
        </section>
      </div>
    </div>
  );
}
