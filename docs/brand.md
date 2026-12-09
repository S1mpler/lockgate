<a href="README.md">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/brand/svg/lockgate-mark-white.svg">
    <img src="../assets/brand/svg/lockgate-mark-black.svg" alt="lockgate" width="40">
  </picture>
</a>

# Brand

The mark shows a canal lock from above: two walls, two pairs of gate leaves, and
a vessel between them. A vessel passes a lock one gate at a time. A script
passes lockgate the same way: each tool call waits at the policy before it goes
through.

All files are in [`assets/brand`](../assets/brand).

## The three forms

<table>
  <tr>
    <th>Logo</th>
    <th>Mark</th>
    <th>Icon</th>
  </tr>
  <tr>
    <td align="center"><img src="../assets/brand/png/logo/lockgate-logo-black-256.png" alt="Logo: the mark and the word lockgate" height="72"></td>
    <td align="center"><img src="../assets/brand/png/mark/lockgate-mark-black-128.png" alt="Mark: the lock with the vessel" height="72"></td>
    <td align="center"><img src="../assets/brand/png/icon/lockgate-icon-black-128.png" alt="Icon: the mark in a rounded square" height="72"></td>
  </tr>
  <tr>
    <td>The mark with the name. Use it where lockgate is introduced: a README, a talk, a website header.</td>
    <td>The mark alone. Use it where the name is already clear or space is tight.</td>
    <td>The mark in a rounded square. Use it for avatars and app icons. It works on any background.</td>
  </tr>
</table>

## Files

| Form | Vector                                           | PNG sizes                  | Colors       |
| ---- | ------------------------------------------------ | -------------------------- | ------------ |
| Logo | [`svg/lockgate-logo-*.svg`](../assets/brand/svg) | 64, 128, 256, 512 px high  | black, white |
| Mark | [`svg/lockgate-mark-*.svg`](../assets/brand/svg) | 64, 128, 256, 512, 1024 px | black, white |
| Icon | [`svg/lockgate-icon-*.svg`](../assets/brand/svg) | 64, 128, 256, 512, 1024 px | black, white |

Use the SVG where you can. The logo's letters are outlines, so it needs no font.

## Light and dark backgrounds

Use the black files on light backgrounds and the white files on dark ones.
On GitHub, this switches with the reader's theme:

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/svg/lockgate-logo-white.svg">
  <img src="assets/brand/svg/lockgate-logo-black.svg" alt="lockgate" width="340">
</picture>
```

The npm website does not switch themes. Package READMEs there use the black
icon, which is readable on both.

## Favicon

[`assets/brand/favicon`](../assets/brand/favicon) holds the files for a website.
Copy them to the site's root and add this to `<head>`:

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
```

- `favicon.svg` turns white in dark mode by itself.
- `favicon.ico` holds 16, 32, 48, 64, 128 and 256 px.
- `favicon-white.ico` is the white version.

## Construction

Every length in the mark is 10 · φⁿ, where φ is the golden ratio.

<p align="center">
  <img src="../assets/brand/svg/lockgate-construction.svg" alt="Construction sheet of the mark with its guide circles" width="640">
</p>

## Do not

- Do not redraw, stretch, rotate or recolor the mark.
- Do not set the logo in another typeface.
- Keep clear space around it of at least the height of the vessel.
- Do not use it in a way that suggests lockgate endorses your product.
