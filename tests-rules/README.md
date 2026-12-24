# Firestore rules tests

Both need Java 21+ and run against local emulators (nothing touches the real project).

Rules unit tests:

```bash
npx -y -p firebase-tools@13 firebase emulators:exec --only firestore --project demo-ffh "node --test tests-rules/rules.test.cjs"
```

League chat flow (the app's real chat code, two accounts, real rules):

```bash
npx -y -p firebase-tools@13 firebase emulators:exec --only firestore,auth --project demo-ffh "FFH_EMULATOR=1 TS_NODE_TRANSPILE_ONLY=1 node -r ts-node/register tests-rules/chatFlow.ts"
```
