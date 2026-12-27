export default {
  id: 'mqtt-client',
  toolId: 'mqtt-client',
  category: 'webapp',
  title: 'MQTT Client — topic explorer and publisher over WebSocket',
  summary: 'How to connect to an MQTT 3.1.1 broker over WebSocket, subscribe, browse the topic tree, read values and numeric history, publish, clear retained messages and export the log.',
  tags: ['MQTT', 'MQTT 3.1.1', 'MQTT explorer', 'WebSocket', 'WSS', 'Mosquitto', 'HiveMQ', 'Home Assistant', 'Tasmota', 'zigbee2mqtt', 'IoT', 'Topic tree', 'QoS', 'Retained'],
  readTime: '7 min read',
  content: `
# MQTT Client

The **MQTT Client** is a topic explorer and publisher for MQTT **3.1.1**, standing in for a desktop MQTT explorer. You connect to a broker, subscribe, watch the topics fill a tree, inspect values and their history, and publish. It runs in the browser and connects over **WebSocket**, because a browser cannot open a raw TCP socket.

## What you need

- A broker with a **WebSocket listener**: \`ws://host:port\` or \`wss://host:port/path\`. A plain TCP listener on port 1883 is not enough.
- A current browser. No driver, hardware or install.
- \`wss://\` when this app is served over \`https://\`: the browser blocks \`ws://\` there (mixed content), and the tool warns you.

For Mosquitto, a WebSocket listener looks like this (anonymous access is for testing only; use a \`password_file\` otherwise):

\`\`\`
listener 9001
protocol websockets
allow_anonymous true
\`\`\`

For a self-signed certificate, first open \`https://<broker>:<port>\` in a tab and accept the warning.

## How to connect

1. Open the tool. The lamp reads **DISCONNECTED** and **Connect** is the highlighted button.

![The tool before any connection](/wiki/shots/mqtt-client-start.png)

2. Type the **Broker** URL, and **User** and **Password** if needed. Open **Settings** for presets, client id, keep-alive, clean session and last will. To keep the connection for next time, type a profile name and press **Save**.

![Connection settings and profiles](/wiki/shots/mqtt-client-settings.png)

3. Under **Subscriptions**, type a topic filter, pick a QoS and press **Subscribe**. \`+\` matches one level, \`#\` all remaining levels (last position only). Filters added now are sent when you connect, and again after every later connect.

![Two filters waiting for a connection](/wiki/shots/mqtt-client-subscribe.png)

4. Press **Connect**. The lamp goes to **CONNECTING** then **CONNECTED**, each subscription shows its granted QoS or **refused**, and the topic tree starts filling. A refused connection shows the broker's reason.

## How to explore without a broker

1. Press **Load example**. The lamp reads **SAMPLE** and a banner stays on screen: these are made-up \`home/\` and \`lab/\` topics on \`broker.example.com\`. Nothing is connected and nothing can be sent. **Exit example** brings back your own session as you left it.

![The labelled example session](/wiki/shots/mqtt-client-example.png)

## How to browse topics and read values

1. Open and close branches with the arrows, or with **Expand all** and **Collapse all**. A branch shows how many topics and messages are under it (5t 14m); a topic shows its message count and last value. **RET** marks a last value that arrived as a retained message.

![Topic tree with one branch collapsed](/wiki/shots/mqtt-client-tree.png)

2. Click a topic. The right pane shows its value (JSON is indented), message count, QoS, retained flag, size and arrival time. The view switch offers **auto**, **text**, **JSON** and **hex**. **Copy** copies the value.

![A JSON value with its flags](/wiki/shots/mqtt-client-value.png)

3. For numbers, a chart draws the history with min, max and last. With a JSON object, pick the field from the list above the chart. Click a row in the history table to show that earlier value.

![Numeric history of one topic](/wiki/shots/mqtt-client-chart.png)

## How to publish

1. Click a topic, or press **Use in publish**, then edit the topic, payload, format (**text** or **hex**), QoS and **retain**. Topic names cannot contain \`+\` or \`#\`. Press **Publish** (enabled once connected). The result line reports success or the reason it failed.

![The publish panel (disabled in the example)](/wiki/shots/mqtt-client-publish.png)

2. To remove a retained message, select its topic and press **Clear retained**. After you confirm, the tool publishes an empty retained payload at QoS 1. The button needs a live connection. The broker sends this to current subscribers too, so a device listening on that topic will receive an empty message.

## How to work with the message log

1. Open **Message log**. It lists incoming (**IN**) and your own (**OUT**) messages, newest first. Click a row to see that message above. The arrows button makes the panel taller.

![Message log in the taller panel](/wiki/shots/mqtt-client-log.png)

2. Type in **filter topic or payload** to narrow both the tree and the log.

![Filtering on psu](/wiki/shots/mqtt-client-filter.png)

3. **Pause** holds incoming messages in a queue until **Resume**. **Export JSON** saves the messages in the log with text and base64 payloads. The trash button clears messages and topics.

## How to find common device topics

1. Open the **Guide** tab for the Home Assistant, Tasmota and zigbee2mqtt layouts. A **use** button puts that filter in the subscription box.

![Topic layout guide](/wiki/shots/mqtt-client-guide.png)

## Panels and controls

| Area | Contents |
|---|---|
| Title strip | Status lamp, Connect / Disconnect, Load example |
| Connection bar | Saved profile, broker URL, user, password, Settings |
| Topic tree | Filter box, expand and collapse, counts and last values |
| Subscriptions | Filter, requested and granted QoS, state, unsubscribe |
| Selected topic | Value, flags, chart, history, Copy, Use in publish, Clear retained |
| Bottom panel | Publish, Message log, Session log, Guide; Pause, Export JSON, Clear |

On a narrow window the panes stack.

![Narrow window layout](/wiki/shots/mqtt-client-narrow.png)

## Passwords and privacy

The password box is masked and is **never saved**: not in profiles, not in the Session Log and not in exports. If a broker echoes it in an error, it is masked. Profiles saved by an earlier version with a remembered password have it removed when the tool opens. A URL with \`user:password@\` in it is rejected. Last-will text and payloads are not treated as secrets, so do not put passwords in them.

On a **public test broker** anyone can subscribe to \`#\` and read what you publish.

## Troubleshooting

- **Connection closed (code 1006) at once:** wrong address or port, no WebSocket listener, rejected certificate, or the broker refused the \`mqtt\` subprotocol. Browsers hide the reason; check the broker log.
- **Bad user name or password / not authorized:** check the credentials and the broker ACL.
- **Timed out waiting for CONNACK:** the host answers but does not speak MQTT, or is overloaded.
- **No PINGRESP:** the network dropped while idle. Connect again.
- **\`$SYS\` topics missing:** filters starting with \`#\` or \`+\` do not match them. Subscribe to \`$SYS/#\`.

## Limits

- MQTT 3.1.1 only; no MQTT 5.0 properties or shared subscriptions.
- WebSocket only; no client certificates.
- No automatic reconnect and no session resumption. In-flight QoS 1 and 2 messages fail if the connection drops.
- Keeps the latest 1000 messages (history and chart come from these), lists up to 500 in the log, and up to 5000 topics. A queue of 5000 holds messages while paused; extra ones are dropped and counted.
- No broker administration and no broker discovery.
`,
};
