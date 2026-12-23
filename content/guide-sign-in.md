# Behind a login

One check signs in and saves it. The others start signed in.

This needs the [Starter plan](plans.md) or higher.

## Set it up

1. On the **Checks** page, under **Saved sign-ins**, add a name such as
   `qa-admin`.
2. Make a check that signs in, and choose **signs in and saves to qa-admin**:

> Go to qa.shop.example/login, sign in as qa-admin@shop.example with password …, and confirm the dashboard greets QA Admin.

3. For every other check, choose **starts signed in as qa-admin**. Its task begins
   after the login:

> Open qa.shop.example/invoices/42 and confirm it shows a total.

## Good to know

- **Use a test account.** The password is part of the task, and AI reads it when
  it works out the steps. We store it encrypted, and the saved sign-in too.
- **Run it more often than the sign-in lasts.** Once a day is about 30 runs a
  month.
- **A failed sign-in never replaces one that works.**
- **It doesn't use up a check** in your plan while another active check starts
  from it. Its runs do count.
- **Two roles need two saved sign-ins**, each with its own check.
- **Changing a check's sign-in** makes it work out its steps again.

## When the sign-in has expired

The checks fail with `signed out:` and name the check to run again. If the
others have paused, press **Resume** on them. If this happens often, let the
sign-in check run more often.

An `error` that names the sign-in check means nothing has been saved yet. Run it
once, then press **Resume** on any check that paused.

## What doesn't work

- **Sites that keep the login outside cookies**, in `localStorage` for example.
- **A second factor.** Nobody is there to type the code. Turn it off for the test
  account.
- **A login by emailed link.** The check can't open the email.

## With the API

Make a place to keep the sign-in, then use its id:

```bash
curl -X POST https://api.runbrowser.dev/v1/contexts \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"name": "qa-admin"}'
```

The check that signs in takes `"contextId": "…", "savesContext": true`. The others
take only `contextId`. See [browser contexts](api-reference.md#browser-contexts).
