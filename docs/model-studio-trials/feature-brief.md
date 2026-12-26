# Participant brief · A new feature in your plugin

Build a small inbox classifier in your own native EmDash plugin. Use the Model Studio setup on this site. The site already has a provider and an approved model. It is a controlled local simulator with no external traffic.

Start when you receive this brief and the public platform guide. Include your builds and restarts. Work without implementation help or a prepared solution.

## Required behavior

1. Define and register a new typed model ability under your own namespace. Its input is a strict object with one nonempty string named `message`. Require administrator permissions.
2. Request a strict object containing a `topic` of `billing`, `access` or `other` and a `priority` of `normal` or `urgent`.
3. Use the approved model from your plugin. Display the review with the current request and its destination. Invalidate it after an edit. Require a separate confirmation before execution.
4. Show the validated response inside your plugin. Do not save a record, add credentials, set up a provider or substitute a static answer.

## Synthetic example

Use “My account is locked and I cannot sign in.” The simulator should return topic `access` and priority `urgent`. Stop the clock when both appear together in your plugin after confirmation. A Playground result does not finish the exercise.

After timing, try “Please send a copy of the invoice.” Expect topic `billing` and priority `normal`. Review, edit, then check that the prior confirmation cannot be used. No real support message is needed.
