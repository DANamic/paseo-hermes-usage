Hermes usage adds the Hermes Agent login on your machine to Paseo's Usage list. It shows how much of your Nous plan credit is left, the day the credit renews, and any purchased credit.

`hermes usage` has no figures for the Nous provider, so the plugin asks Hermes itself: it runs a short check through Hermes' own launcher, which calls the function Hermes uses to read your Nous Portal account. Hermes keeps and renews the login. The plugin receives the plan name, the amounts and the renewal date. It never sees a token and stores nothing.

You need Hermes Agent 0.22 or later, with `hermes` on the PATH of the Paseo daemon, signed in to Nous Portal. `HERMES_HOME` and Hermes profiles are respected. Each refresh asks Nous Portal once for the account; Hermes also renews an expired login first. The plugin only reads: it cannot buy credit or change your plan.

Known limits: only Nous Portal balances are shown, not those of other providers you use through Hermes. The plugin depends on an internal Hermes function, so a future Hermes release could require an update here.
