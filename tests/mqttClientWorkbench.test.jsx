import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import MqttClientWorkbench, { mqttLamp } from '../src/components/tools/MqttClientWorkbench.jsx';

// Server render of the idle (not connected) tool: proves the module loads without a browser
// WebSocket or localStorage, and that the idle state describes only what exists.
describe('MqttClientWorkbench', () => {
  it('renders the disconnected state without a browser', () => {
    const html = renderToString(<MqttClientWorkbench />);
    expect(html).toContain('MQTT Client');
    expect(html).toContain('DISCONNECTED');
    expect(html).toContain('wss://broker.hivemq.com:8884/mqtt');
    expect(html).toContain('No messages yet');
    // The password is masked and there is no way to save it.
    expect(html).toContain('type="password"');
    expect(html).not.toContain('Remember password');
    expect(html).not.toContain('Connected to');
  });

  it('shows the empty state with one primary action when idle', () => {
    const html = renderToString(<MqttClientWorkbench />);
    expect(html).toContain('data-empty-state');
    expect(html).toContain('MQTT-DESK');
    expect(html.match(/bg-sky-400 /g)).toHaveLength(1);
  });

  it('labels the example session and never calls it connected', () => {
    const html = renderToString(<MqttClientWorkbench initialSample />);
    expect(html).toContain('Simulated data.');
    expect(html).toContain('SAMPLE');
    expect(html).not.toContain('CONNECTED');
    expect(html).toContain('home/kitchen/climate');
    expect(html).toContain('data-payload="json"');
    expect(html).toContain('History of temperature');
    expect(html).toContain('Example session: exit it to use a broker.');
  });

  it('lists the example messages in the log', () => {
    const html = renderToString(<MqttClientWorkbench initialSample initialTab="log" />);
    expect(html).toContain('home/kitchen/light/set');
    expect(html).toContain('OUT');
  });

  it('goes offline on a disconnect', () => {
    expect(mqttLamp({ state: 'disconnected' })).toEqual({ state: 'offline', label: 'DISCONNECTED' });
    expect(mqttLamp({ state: 'connected' })).toEqual({ state: 'ready', label: 'CONNECTED' });
    expect(mqttLamp({ sample: true, state: 'connected' }).label).toBe('SAMPLE');
  });
});
