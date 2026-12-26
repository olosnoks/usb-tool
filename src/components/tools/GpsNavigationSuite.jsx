import React from 'react';
import GpsWardriverDeck from '../GpsWardriverDeck';

/** The `wardrive` / `ubx` tool: one GNSS receiver console with its views. */
export default function GpsNavigationSuite({
  initialTab = 'wardrive',
  latestTextStream = '',
  isConnected = false,
  onLogMessage = () => {},
  onSendRawBytes = () => {}
}) {
  return (
    <GpsWardriverDeck
      initialTab={initialTab}
      latestTextStream={latestTextStream}
      isConnected={isConnected}
      onLogMessage={onLogMessage}
      onSendRawBytes={onSendRawBytes}
    />
  );
}
