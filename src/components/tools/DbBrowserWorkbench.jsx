import React from 'react';
import SqliteStudio from './dbbrowser/SqliteStudio.jsx';

/**
 * DB Browser.
 *
 *  - SQLite: a database studio (./dbbrowser/) that creates and opens files,
 *    edits structure and data, runs SQL, imports and exports, replays a -wal
 *    file and looks for deleted rows. Runs in the browser on sql.js (WASM).
 *  - Endpoint: query an HTTP database or REST endpoint and read the JSON as a
 *    table (./dbbrowser/Endpoint.jsx).
 */
export default function DbBrowserWorkbench({ onLogMessage }) {
  return <SqliteStudio log={(m) => onLogMessage?.(m)} />;
}
