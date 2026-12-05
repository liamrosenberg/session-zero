import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

/**
 * Monochrome top-level React Error Boundary so malformed imports or unexpected runtime errors
 * show a clean recovery screen instead of a blank white page (B6).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'An unexpected rendering error occurred.';
    return { hasError: true, errorMessage: message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Session Zero uncaught UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearCacheAndReload = () => {
    try {
      window.localStorage.removeItem('session-zero.characters.v1');
      window.localStorage.removeItem('session-zero.dirty-characters.v1');
      window.localStorage.removeItem('session-zero.campaigns.v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 p-6 text-zinc-100">
        <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-zinc-100">
            <AlertTriangle className="h-5 w-5 shrink-0 text-zinc-300" />
            <h1 className="text-sm font-semibold tracking-tight">Something went wrong</h1>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-zinc-400">
            Session Zero encountered an unexpected error while rendering this view. Your saved
            cloud data is safe. You can reload the app or clear the local browser cache if a
            corrupted local record caused the crash.
          </p>

          {this.state.errorMessage && (
            <pre className="mt-3 max-h-28 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] text-zinc-400">
              {this.state.errorMessage}
            </pre>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reload App
            </button>
            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local Cache &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
