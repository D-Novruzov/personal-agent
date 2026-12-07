import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useLatestBrief, useRunBrief } from '../hooks/queries';
import { useSpeaker } from '../hooks/useSpeaker';

export function BriefScreen() {
  const { data: brief, isLoading } = useLatestBrief();
  const runBrief = useRunBrief();
  const speaker = useSpeaker(navigator.language || 'en-US');

  return (
    <div className="p-4">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Brief</h1>
        <div className="flex gap-2">
          {speaker.supported &&
            (speaker.speaking ? (
              <button
                onClick={speaker.stop}
                className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm dark:bg-slate-700"
              >
                ⏹ Stop
              </button>
            ) : (
              <button
                onClick={() => brief && speaker.speak(stripMarkdown(brief.content))}
                disabled={!brief}
                className="rounded-lg bg-slate-200 px-3 py-1.5 text-sm disabled:opacity-40 dark:bg-slate-700"
              >
                🔊 Read aloud
              </button>
            ))}
          <button
            onClick={() => runBrief.mutate()}
            disabled={runBrief.isPending}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {runBrief.isPending ? 'Running…' : 'Brief me now'}
          </button>
        </div>
      </div>

      {runBrief.data && (
        <p role="status" className="mb-3 text-sm text-slate-500 dark:text-slate-400">
          {runBrief.data.status === 'queued'
            ? 'Brief queued. It appears here when the run finishes (about a minute).'
            : 'A brief is already running; it appears here when it finishes.'}
        </p>
      )}

      {isLoading && <p className="text-sm text-slate-400">Loading brief…</p>}

      {brief && (
        <>
          <p className="mb-3 text-xs text-slate-400">
            Generated {new Date(brief.createdAt).toLocaleString()}
          </p>
          <article className="prose-brief">
            <Markdown remarkPlugins={[remarkGfm]}>{brief.content}</Markdown>
          </article>
        </>
      )}
    </div>
  );
}

/** Flatten markdown to something pleasant for speech. */
function stripMarkdown(md: string): string {
  return md
    .replace(/[#>*_`]/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/\n{2,}/g, '. ')
    .trim();
}
