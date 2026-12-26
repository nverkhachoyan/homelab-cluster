# Matter

Controls Matter devices directly over your network, through the
[Open Home Foundation Matter Server](https://github.com/matter-js/matterjs-server). For now it
supports lights, blinds and shades.

## Settings

```yaml
matter:
  url: ws://192.168.1.50:5580/ws
  blinds:
    - { name: Bedroom, nodeId: 1 }
  lights:
    - { name: Bed light, nodeId: 2 }
```

The server has no login, so make sure only the hub can reach its port. `endpoint` is 1 unless a
device has several parts, such as two motors. A light shows only the controls it supports.

## Schedule

Set daily times on the card. They are saved in the hub's data folder, use the hub's local time (set
`TZ`), and a move is retried for up to 30 minutes if the blinds do not answer.

Positions are percent open, as in the Alexa app. Matter itself counts percent closed.

## Add a device

A device can stay in Alexa, Google Home or Apple Home and be used here too.

1. In the app that has it, share the device. Alexa calls this "Other Assistants and Apps". The app
   shows a code that works for a few minutes.
2. Send the code to the server from a machine that can reach it. This needs Node 22 or later:

```sh
node -e '
const [url, code] = process.argv.slice(1);
const socket = new WebSocket(url);
socket.onopen = () => socket.send(JSON.stringify({
  message_id: "1", command: "commission_with_code", args: { code, network_only: true },
}));
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.message_id !== "1") return;
  console.log(message.result?.node_id ?? message.details);
  socket.close();
};
' ws://127.0.0.1:5580/ws 12345678901
```

3. Add the node ID it prints to `hub.yaml`. To drop the copy from the Alexa card, list the device's
   Alexa name under `hide` in the `alexa` settings.

On a weak Thread connection this can report "Operation aborted" although the device was added.
Restart the server and send `get_nodes` the same way before trying again. The plugin loads the
missing details itself.

## How it works

The hub checks lights every 30 seconds. It checks blinds every 5 minutes, and every 2 seconds while
they move. A move made with a
remote or another app can therefore take up to 5 minutes to show.
