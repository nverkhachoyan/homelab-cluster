# Matter

Controls Matter devices directly over your network, through the
[Open Home Foundation Matter Server](https://github.com/matter-js/matterjs-server). For now it
supports blinds and shades.

## Settings

```yaml
matter:
  url: ws://192.168.1.50:5580/ws
  blinds:
    - name: Bedroom
      nodeId: 1
      schedule:
        - { at: "11:00", closedPercent: 40 }
        - { at: "19:00", closedPercent: 89 }
```

Positions are percent closed: 0 is fully open. Alexa shows percent open instead, so 27 here is 73
there.

`schedule` is optional and runs every day. Times are local (set `TZ`) and in 24-hour form. A move is
retried for up to 30 minutes if the blinds do not answer.

The server has no login, so make sure only the hub can reach its port. `endpoint` is 1 unless a
device has several motors.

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

3. Add the node ID it prints to `hub.yaml`.

On a weak Thread connection this can report "Operation aborted" although the device was added.
Restart the server and send `get_nodes` the same way before trying again. The plugin loads the
missing details itself.

## How it works

The hub checks each device every 5 minutes, and every 2 seconds while it moves. A move made with a
remote or another app can therefore take up to 5 minutes to show.
