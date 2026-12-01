import React from 'react';
import { RefreshCw, Sparkles } from 'lucide-react';

export default function TasteProfileCard({
  profile,
  isLoading,
  error,
  onRefresh,
  empty = false,
  emptyMessage,
}) {
  if (empty) {
    return (
      <section className="rounded-3xl bg-white border border-line px-5 sm:px-6 py-6 shadow-[0_12px_30px_rgba(42,24,72,0.06)]">
        <div className="flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-violet mt-0.5 shrink-0" />
          <div>
            <h2 className="font-serif text-2xl font-bold text-ink">Your taste profile</h2>
            <p className="text-sm text-mute mt-2 leading-relaxed max-w-xl">
              {emptyMessage ||
                'Like, dislike, or save a few recommendations first. Once you have enough reactions, a short taste profile will appear here.'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-3xl bg-white border border-line px-5 sm:px-6 py-6 shadow-[0_12px_30px_rgba(42,24,72,0.06)]">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <Sparkles className="w-5 h-5 text-violet mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-serif text-2xl font-bold text-ink">Your taste profile</h2>
            {isLoading && !profile && (
              <p className="text-sm text-mute mt-2">Building your taste profile…</p>
            )}
            {error && (
              <p className="text-sm text-accent mt-2 leading-relaxed">{error}</p>
            )}
            {profile?.summary && (
              <p className="text-sm text-ink mt-3 leading-relaxed">{profile.summary}</p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-2 self-start rounded-full bg-violet/10 px-4 py-2 text-sm font-semibold text-ink hover:bg-lime disabled:opacity-40"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh profile
        </button>
      </div>

      {profile && (
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Likes</p>
            <ul className="space-y-1.5">
              {(profile.likes || []).map((item, idx) => (
                <li key={`like-${idx}`} className="text-sm text-ink leading-snug">
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-xs tracking-[0.14em] uppercase text-mute mb-2">Dislikes</p>
            {(profile.dislikes || []).length > 0 ? (
              <ul className="space-y-1.5">
                {profile.dislikes.map((item, idx) => (
                  <li key={`dislike-${idx}`} className="text-sm text-mute leading-snug">
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-mute">Nothing clear yet.</p>
            )}
          </div>
        </div>
      )}

      {profile?.suggestionHint && (
        <p className="mt-5 text-sm rounded-2xl bg-paper px-4 py-3 text-ink leading-relaxed">
          <span className="font-semibold">Next tip:</span> {profile.suggestionHint}
        </p>
      )}
    </section>
  );
}
