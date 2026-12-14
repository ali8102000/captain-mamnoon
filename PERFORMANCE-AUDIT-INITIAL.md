# Captain Mamnoon performance audit — checkpoint

Date: 2026-12-15

The repository is currently on `feat/custom-original-app-icons-20261213` at commit `7073960`, with no uncommitted changes before this audit. `origin/main` is at `5e78961`; the current icon branch is intentionally preserved.

Initial findings:

- The project has the same broad Expo + web structure as mamnoon, but its files are not byte-identical and must be reviewed before porting fixes.
- Expo package has `expo-image` and `expo-image-picker`, but not `expo-image-manipulator` or a mobile query cache layer.
- Mobile `messages.tsx` uses `ScrollView` + `chats.map()` and fetches chats without `range`/`limit`.
- Mobile `history.tsx` fetches up to 1000 service requests, processes up to 500 locally, and creates one private-storage signed URL per attachment row.
- Mobile `profile.tsx` uploads avatar bytes using the picker MIME/extension without a guaranteed resize/WebP conversion.
- Native admin region/category files contain `SELECT *`/image upload paths and many generic ActivityIndicator states.
- The first Python inventory attempt had a malformed regex; a second safe scan completed and found the same main hotspots plus many admin screens. No performance code has been modified yet in captain.
- Existing migrations contain the same baseline request/offer/chat/message/transaction indexes as mamnoon; a new migration must be derived from captain queries and must not blindly duplicate indexes.

Next safe actions: compare the five critical files against mamnoon, add only compatible pagination/image/skeleton changes, run captain web and Expo checks, then document and commit on the current icon branch or a dedicated performance branch without changing other repositories.
