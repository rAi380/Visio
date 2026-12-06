import { ArrowDown, Eraser } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

export function WhiteboardPanel({
  socket,
  isHost,
  strokes,
  aiDiagram,
  onClear,
}) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const [penColor, setPenColor] = useState('#38BDF8');

  const drawSegment = (ctx, seg) => {
    ctx.strokeStyle = seg.color || '#38BDF8';
    ctx.lineWidth = seg.width || 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.x0, seg.y0);
    ctx.lineTo(seg.x1, seg.y1);
    ctx.stroke();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const seg of strokes) {
      drawSegment(ctx, seg);
    }
  }, [strokes]);

  const getCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e) => {
    drawingRef.current = true;
    lastPointRef.current = getCoords(e);
  };

  const handlePointerMove = (e) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const nextPoint = getCoords(e);
    const seg = {
      x0: lastPointRef.current.x,
      y0: lastPointRef.current.y,
      x1: nextPoint.x,
      y1: nextPoint.y,
      color: penColor,
      width: 2.5,
    };
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) drawSegment(ctx, seg);
    socket?.emit('whiteboard:draw', seg);
    lastPointRef.current = nextPoint;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  return (
    <div className="flex flex-col h-full p-4 space-y-4 overflow-y-auto custom-scrollbar text-slate-100">
      {/* AI Suggested Whiteboard Concept Map */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">
            AI Whiteboard Diagram Suggestion
          </span>
          {aiDiagram?.topic && (
            <span className="text-blue-400 truncate max-w-[160px]">
              {aiDiagram.topic}
            </span>
          )}
        </div>

        {aiDiagram?.diagram ? (
          <div className="rounded-lg border border-slate-800 bg-slate-900 p-3.5 space-y-3">
            <p className="text-xs font-semibold text-white">
              {aiDiagram.diagram.title || aiDiagram.topic}
            </p>

            {aiDiagram.diagram.flowSteps?.length > 0 && (
              <div className="space-y-1.5">
                {aiDiagram.diagram.flowSteps.map((step, idx) => (
                  <div key={idx} className="flex flex-col items-center">
                    <div className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 text-center">
                      {step}
                    </div>
                    {idx < aiDiagram.diagram.flowSteps.length - 1 && (
                      <ArrowDown className="h-3.5 w-3.5 text-blue-400 my-1" />
                    )}
                  </div>
                ))}
              </div>
            )}

            {aiDiagram.diagram.formulaOrNote && (
              <div className="rounded-md bg-slate-950 border border-slate-800 px-3 py-2 text-xs font-mono text-emerald-300">
                {aiDiagram.diagram.formulaOrNote}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-400">
            Structured concept flowcharts generated from the teacher's speech appear here automatically.
          </div>
        )}
      </div>

      {/* Live Collaborative Sketch Canvas */}
      <div className="space-y-2 flex-1 flex flex-col">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            Shared Class Sketchpad
          </span>
          <div className="flex items-center gap-1.5">
            {['#38BDF8', '#34D399', '#FBBF24', '#F87171', '#FFFFFF'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPenColor(c)}
                className={`h-4 w-4 rounded-full cursor-pointer border ${
                  penColor === c ? 'border-white scale-110' : 'border-slate-700'
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Select color ${c}`}
              />
            ))}
            {isHost && (
              <button
                type="button"
                onClick={onClear}
                className="ml-2 p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                title="Clear whiteboard"
              >
                <Eraser className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={360}
          height={320}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="w-full rounded-lg border border-slate-800 bg-slate-950 touch-none cursor-crosshair"
        />
      </div>
    </div>
  );
}
