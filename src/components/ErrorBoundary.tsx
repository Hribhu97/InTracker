import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = 'Something went wrong while loading your workspace. Please refresh and try again.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendlyMessage =
          'Your account does not have permission to view or update this record. Please sign out and sign back in with your verified Google account.';
      } else if (this.state.message.includes('Quota exceeded')) {
        friendlyMessage =
          'Daily database usage quota has been reached. Quota resets automatically at midnight Pacific time.';
      }

      return (
        <div className="min-h-screen bg-[#F6F7F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#FBFCFA] border border-[#DFE4E0] rounded-lg p-8">
            <h1 className="text-xl font-semibold text-[#1C2420] mb-2">Unable to load view</h1>
            <p className="text-sm text-[#526058] leading-relaxed mb-6">{friendlyMessage}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 text-sm font-medium bg-[#1C4430] text-[#F6F7F5] rounded-md hover:bg-[#163324] transition-colors cursor-pointer"
            >
              Reload InTracker
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
