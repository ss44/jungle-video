<h1 align="center">
  <a href="https://junglevideo.netlify.app/">
    <img src="src/assets/logo.svg" width="360" alt="Jungle Video">
  </a>
</h1>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/store.png">
    <img src="docs/walkthrough.webp" width="672" alt="Walking up to the New Releases shelf, picking up Deep Signal and flipping the VHS case to read the back">
  </picture>
</p>

---

**Browse your Plex library like it’s 1995.**

Jungle Video is a love letter to Friday nights at the video store. Sign in with Plex on your desktop or phone, pick a server and walk the aisles. Flip a VHS case to read the back, ask the clerk for a recommendation or stumble across a movie or TV show you forgot you had.

Found tonight’s pick? Open a movie or episode in Plex Web. On mobile, you can also open a movie or series in the Plex app.

There’s nothing extra to install or host. Your browser connects directly to your Plex server. Jungle Video doesn’t collect your library or track what you browse. Your Plex token stays in memory unless you choose **Remember me on this device**.

[**Enter Jungle Video**](https://junglevideo.netlify.app/) · [Controls and privacy](docs/using-the-store.md)

---

## Development

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

Run `npm run build` to type-check and build the app in `dist/`. Use `npm run preview` to try the build locally. See the [hosting guide](docs/self-hosting-and-release.md) to run your own copy.

## Contribution

Check the [roadmap](docs/roadmap.md) and follow [AGENTS.md](AGENTS.md). Open a focused pull request explaining what changed and how you tested it. Add a regression test for each fix or new behavior. Use simulated Plex data and keep credentials and personal libraries out of issues, screenshots and commits.

Install the test browsers once with `npx playwright install chromium webkit`. Before submitting, run the following checks.

```sh
npx prettier --check .
npm run build
npm run smoke
npm test
AISLE_WEBKIT=1 npm test
```

## Credit

- All the classic ’90s video stores I grew up walking through, especially Jumbo Video.
- [Three.js](https://threejs.org/) for the store, [Lucide](https://lucide.dev/) for icons, [Fontsource](https://fontsource.org/) for fonts and [ipaddr.js](https://github.com/whitequark/ipaddr.js) for network address checks.
- [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/) and [Playwright](https://playwright.dev/) for development and testing.
- [The Movie Database (TMDB)](https://www.themoviedb.org/) for featured cover art.

## AI Disclosure

This app was created and completed through the use of AI.
