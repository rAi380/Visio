import { Hand, Mic, MicOff, Monitor, VolumeX } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function VideoTile({
  stream,
  name,
  role,
  isHost,
  isLocal = false,
  audioEnabled = true,
  videoEnabled = true,
  screenSharing = false,
  handRaised = false,
  canModerate = false,
  onMuteParticipant,
  compact = false,
}) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const hasLiveVideo =
    stream &&
    stream.getVideoTracks().length > 0 &&
    (videoEnabled || screenSharing);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center ${
        compact ? 'aspect-video min-h-[120px]' : 'w-full h-full min-h-[200px]'
      }`}
    >
      {hasLiveVideo ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={`w-full h-full object-cover ${
            isLocal && !screenSharing ? '-scale-x-100' : ''
          }`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 p-4">
          <div className="h-16 w-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-display text-xl font-semibold text-slate-200">
            {initials}
          </div>
          <span className="text-xs text-slate-400">Camera off</span>
        </div>
      )}

      {/* Measured contrast scrim for bottom overlay */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />

      {/* Top right indicators */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        {handRaised && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/90 px-2 py-1 text-xs font-medium text-slate-950">
            <Hand className="h-3.5 w-3.5" />
            Hand Raised
          </span>
        )}
        {screenSharing && (
          <span className="inline-flex items-center gap-1 rounded-md bg-blue-600/90 px-2 py-1 text-xs font-medium text-white">
            <Monitor className="h-3.5 w-3.5" />
            Presenting
          </span>
        )}
      </div>

      {/* Bottom identity & mic bar */}
      <div className="absolute inset-x-3 bottom-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 text-xs text-white">
          <span className="font-medium truncate">
            {name} {isLocal ? '(You)' : ''}
          </span>
          <span className="text-slate-300 shrink-0">
            · {isHost ? 'Teacher' : role === 'teacher' ? 'Teacher' : 'Student'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canModerate && !isLocal && audioEnabled && (
            <button
              type="button"
              onClick={onMuteParticipant}
              title="Mute participant"
              className="p-1.5 rounded-md bg-slate-900/80 hover:bg-red-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              <VolumeX className="h-3.5 w-3.5" />
            </button>
          )}
          <span
            className={`p-1.5 rounded-md ${
              audioEnabled
                ? 'bg-slate-900/80 text-slate-200'
                : 'bg-red-600/90 text-white'
            }`}
            title={audioEnabled ? 'Microphone active' : 'Microphone muted'}
          >
            {audioEnabled ? (
              <Mic className="h-3.5 w-3.5" />
            ) : (
              <MicOff className="h-3.5 w-3.5" />
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
