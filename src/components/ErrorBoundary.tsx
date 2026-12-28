import React from "react";

export interface ErrorBoundaryProps {
  /** Some value that when changed from the previous value will reset the error boundary. */
  getResetHash?: () => string;
}

export interface ErrorBoundaryState {
  hasError: boolean;
  error?: any;
  errorInfo?: React.ErrorInfo;
  lastResetHash?: string;
}

/**
 * From: https://reactjs.org/docs/error-boundaries.html
 */
export class ErrorBoundary extends React.Component<React.PropsWithChildren<ErrorBoundaryProps>, ErrorBoundaryState> {
  static getDerivedStateFromError(error: any): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      error,
      errorInfo: undefined,
      lastResetHash: undefined,
    };
  }

  static getDerivedStateFromProps(
    props: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    if (!state.hasError || props.getResetHash == null || state.lastResetHash === undefined) {
      return null;
    }

    if (props.getResetHash() !== state.lastResetHash) {
      return {
        hasError: false,
        error: undefined,
        errorInfo: undefined,
        lastResetHash: undefined,
      };
    }

    return null;
  }

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  override componentDidCatch(error: any, errorInfo: React.ErrorInfo) {
    console.error(error);
    this.setState({
      hasError: true,
      error,
      errorInfo,
      lastResetHash: this.props.getResetHash?.(),
    });
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div>
          <h2>Something went wrong</h2>
          <div style={{ whiteSpace: "pre-wrap" }}>
            <div>{this.state.error && this.state.error.toString()}</div>
            <div>{this.state.errorInfo?.componentStack}</div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
