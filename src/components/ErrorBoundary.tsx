import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error handled gracefully by fallback UI
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-white px-6 text-center text-slate-900">
          <div className="max-w-sm space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-500">
              <RefreshCw className="h-7 w-7" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Something went wrong</h1>
            <p className="text-sm text-slate-500">
              Your saved Daily, Exam, and Prayer schedules are safe on your device. Tap below to
              reload the app.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-500 px-6 text-sm font-semibold text-white transition-colors hover:bg-blue-600"
            >
              <RefreshCw className="h-4 w-4" />
              Reload planner
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
