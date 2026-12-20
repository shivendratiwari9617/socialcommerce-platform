import { Component, type ErrorInfo, type ReactNode } from 'react';
import { translate, useLocaleStore } from '../i18n';

// Catches a crash in any page so the whole app does not go blank
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Page crashed', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const locale = useLocaleStore.getState().locale;
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6" role="alert">
        <div className="card p-8 max-w-sm text-center space-y-3">
          <h1 className="text-xl font-bold">{translate(locale, 'error.title')}</h1>
          <p className="text-sm text-gray-500">{translate(locale, 'error.body')}</p>
          <div className="flex gap-2 justify-center">
            <button className="btn-primary" onClick={() => window.location.reload()}>{translate(locale, 'error.reload')}</button>
            <a className="btn-secondary" href="/">{translate(locale, 'error.home')}</a>
          </div>
        </div>
      </div>
    );
  }
}
