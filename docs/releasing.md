# Making a release

For whoever publishes the packages. `databook-rdf` goes to npm and `databook` to PyPI, with the same version number.

## Once, before the first release

1. **npm account.** Any account will do, and the first one to publish `databook-rdf` owns the name. Turn on two-factor authentication.
2. **PyPI account.** Turn on two-factor authentication. Then, under **Publishing** in your account, add a pending publisher for GitHub: project `databook`, owner `kurtcagle`, repository `databook`, workflow `release.yml`, environment `pypi`. This lets GitHub publish without a password. It doesn't reserve the name.

## Each release

1. Set the version in `js/package.json`, `js/package-lock.json`, `package.json`, `js/bin/databook.js` (twice), `python/pyproject.toml` and `python/src/databook/__init__.py`. `node scripts/check-version-consistency.mjs` says if one is missing.
2. In `CHANGELOG.md`, put the version and the date over what is under **Unreleased**. Write `docs/releases/VERSION.md`, with full web addresses for its links, because the release on GitHub shows the same text.
3. Merge that to `main`, and wait for the checks.
4. Publish to npm from a fresh copy. The first time has to be by hand, because npm takes a package from GitHub only once it exists.

   ```bash
   git clone https://github.com/kurtcagle/databook.git databook-release
   cd databook-release/js
   npm ci
   npm login
   npm publish --dry-run     # lists what would go
   npm publish
   ```

5. On GitHub, publish a release with the new tag `vVERSION`, such as `v2.0.0`, on `main`. Use `docs/releases/VERSION.md` as its text. That starts [`release.yml`](../.github/workflows/release.yml), which tests the packages again and publishes to PyPI.
6. Install both in an empty folder, as [Installation](installation.md) says, and run `databook --version`.

A version number can't be used twice on npm or PyPI, even after a package is deleted. If something is wrong, fix it in the next version, and run `npm deprecate` or "yank" on the bad one.

## Later: npm from GitHub too

Once the package is on npm, GitHub can publish that one as well:

```bash
npm install -g npm@latest
npm trust github databook-rdf --repo kurtcagle/databook --file release.yml --env npm --allow-publish
```

Then set the repository variable `NPM_FROM_GITHUB` to `true`, under **Settings**, **Secrets and variables**, **Actions**, **Variables**. From then on, leave out step 4.
