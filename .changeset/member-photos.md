---
"@clonaar/core": minor
"@clonaar/store-sqlite": minor
"@clonaar/server": minor
---

Members can add a photo beside their name. The page makes it a 256-pixel square JPEG in the browser; the server takes only a small JPEG and removes everything hidden in it (where it was taken, the camera, comments) before keeping it, locked like the memories. Photos are shown only to people signed in to the same server, come in the memories file, are deleted with the member, and an administrator can take one down. People without a photo show the first letter of their name. A server can turn photos off (`photos: false`); a hosted Clonaar Memory keeps them off until `HOSTED_PHOTOS=on`.
