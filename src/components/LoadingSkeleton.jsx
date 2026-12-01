import React, { useState, useEffect } from 'react';
import { BrainCircuit, RefreshCw } from 'lucide-react';

const LOADING_MESSAGES = [
  'Synthesizing tailored recommendations...',
  'Analyzing your preferences and dietary/style parameters...',
  'Integrating your past like/dislike feedback signals...',
  'Curating top 3 high-confidence suggestions...',
  'Formatting custom tips and estimated budget breakdown...',
];

export default function LoadingSkeleton({ _category = 'recommendations', retryMessage = null }) {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setMsgIdx((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 2200);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="space-y-6">
      {/* Status banner */}
      <div
        className="flex items-center gap-3 text-sm text-mute"
      >
        {retryMessage ? (
          <RefreshCw className="w-4 h-4 animate-spin" />
        ) : (
          <BrainCircuit className="w-4 h-4" />
        )}
        <span>{retryMessage || LOADING_MESSAGES[msgIdx]}</span>
      </div>

      {/* 3 Skeleton Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 animate-pulse">
        {[1, 2, 3].map((n) => (
          <div
            key={n}
            className="bg-card border border-line p-6 flex flex-col justify-between space-y-4"
          >
            <div>
              {/* Header badges */}
              <div className="flex justify-between items-center mb-4">
                <div className="h-5 w-20 bg-line rounded-full" />
                <div className="h-5 w-16 bg-line rounded-full" />
              </div>

              {/* Title skeleton */}
              <div className="h-6 w-3/4 bg-line rounded-lg mb-3" />
              <div className="h-4 w-full bg-[#ebe4d8] rounded-lg mb-2" />
              <div className="h-4 w-5/6 bg-[#ebe4d8] rounded-lg mb-4" />

              {/* Details pills */}
              <div className="space-y-2 mb-4">
                <div className="h-3 w-28 bg-line rounded-md mb-2" />
                <div className="flex flex-wrap gap-2">
                  <div className="h-6 w-24 bg-[#ebe4d8] rounded-lg" />
                  <div className="h-6 w-20 bg-[#ebe4d8] rounded-lg" />
                  <div className="h-6 w-28 bg-[#ebe4d8] rounded-lg" />
                </div>
              </div>

              {/* Tips skeleton */}
              <div className="p-3 bg-amber-50/40 rounded-xl space-y-2">
                <div className="h-3 w-24 bg-amber-200/60 rounded" />
                <div className="h-3 w-full bg-amber-100/60 rounded" />
                <div className="h-3 w-4/5 bg-amber-100/60 rounded" />
              </div>
            </div>

            {/* Footer buttons skeleton */}
            <div className="pt-4 border-t border-slate-100 flex justify-between items-center">
              <div className="flex gap-2">
                <div className="h-7 w-16 bg-line rounded-xl" />
                <div className="h-7 w-16 bg-line rounded-xl" />
              </div>
              <div className="h-7 w-16 bg-line rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
