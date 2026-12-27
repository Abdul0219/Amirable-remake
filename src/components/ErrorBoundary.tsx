import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { logger, downloadAppLog } from '../lib/logger';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

/** Top-level safety net: prevents a render crash from losing access to the app. */
export class ErrorBoundary extends React.Component<Props, State> {
  // @types/react is not installed in this project, so declare props explicitly
  // for the TypeScript compiler.
  props!: Readonly<Props>;
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unknown error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    logger.error('Application render error', `${error.stack || error.message}\n${info.componentStack || ''}`);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="overlay-scroll desktop-scrollbar h-dvh flex items-center justify-center bg-slate-100 p-6">
        <div className="max-w-lg w-full bg-white border border-red-300 rounded-lg shadow-lg p-6 space-y-4 text-sm">
          <div className="flex items-center gap-2 text-red-700 font-bold text-lg">
            <AlertTriangle className="w-6 h-6" />
            Something went wrong
          </div>
          <p className="text-gray-700">
            The application hit an unexpected error. Your saved hotel data is untouched — export a backup
            after reloading, and download the diagnostic log if the problem continues.
          </p>
          <pre className="bg-slate-50 border rounded p-3 text-xs text-red-800 whitespace-pre-wrap break-words">
            {this.state.message}
          </pre>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={this.handleReload}
              className="px-5 py-2 bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white font-bold rounded"
            >
              RELOAD APPLICATION
            </button>
            <button
              onClick={downloadAppLog}
              className="px-5 py-2 border border-slate-400 rounded font-semibold text-gray-700 hover:bg-slate-50"
            >
              DOWNLOAD DIAGNOSTIC LOG
            </button>
          </div>
        </div>
      </div>
    );
  }
}
