# Alexa

Uses `alexa-remote2`, an unofficial client for the Alexa app's API. Amazon can change that API or
limit requests at any time.

## Sign in

1. Set `loginProxy.host` to the address your browser uses to reach the hub, and expose
   `loginProxy.port` (3456 by default).
2. Start the hub and open `http://<host>:<port>`.
3. Sign in to Amazon. The session is saved in `<dataDir>/alexa-auth.json` and refreshes itself.

`defaultDevice` is the Echo's name in the Alexa app.

`hide` lists smart home devices to leave out, by their name in the Alexa app. Use it for devices
that another plugin controls.
