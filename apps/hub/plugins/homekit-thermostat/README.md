# HomeKit thermostat

Talks to the thermostat directly over your network. It works with any thermostat that uses the
standard HomeKit thermostat service, but has only been used with a Honeywell T5/T6.

## Pair

The thermostat must not be paired with Apple Home, because HomeKit devices accept one owner.

1. Put the thermostat in HomeKit pairing mode and note its 8-digit code.
2. Find its address, port and device ID, for example with `avahi-browse -rt _hap._tcp` (the ID is the
   `id=` value).
3. Pair, and save the result in the hub's data folder:

```sh
node -e '
const { HttpClient } = require("hap-controller");
const [deviceId, host, port, code] = process.argv.slice(1);
const client = new HttpClient(deviceId, host, Number(port));
client.pairSetup(code).then(() => console.log(JSON.stringify(client.getLongTermData())));
' AA:BB:CC:DD:EE:FF 192.168.1.50 80 123-45-678 > data/homekit-thermostat-pairing.json
```

Keep that file private: it controls the thermostat.
