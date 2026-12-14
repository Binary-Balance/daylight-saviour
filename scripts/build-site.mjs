import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

const output = 'dist/site';
const template = readFileSync('site/page.html', 'utf8');
const pages = {
  help: [
    'Help',
    'Choose your time zone, check the next clock change and manage reminders.',
  ],
  privacy: [
    'Privacy policy',
    'How Daylight Saviour uses your data and how to delete a reminder registration.',
  ],
  acknowledgements: [
    'Acknowledgements',
    'The data, software and people behind Daylight Saviour.',
  ],
};

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const file of ['site.css', 'coast.svg']) {
  copyFileSync(`site/${file}`, `${output}/${file}`);
}
for (const file of ['icon.png', 'favicon.png']) {
  copyFileSync(`apps/mobile/assets/images/${file}`, `${output}/${file}`);
}

for (const [slug, [title, intro]] of Object.entries(pages)) {
  const body = readFileSync(`site/${slug}.html`, 'utf8');
  const sections = [...body.matchAll(/<h2 id="([a-z-]+)">([^<]+)<\/h2>/g)];
  const contents = sections
    .map(([, id, label]) => `<a href="#${id}">${label}</a>`)
    .join('\n');
  const html = template
    .replace('{{slug}}', slug)
    .replaceAll('{{title}}', title)
    .replace('{{intro}}', intro)
    .replace('{{contents}}', contents)
    .replace('{{body}}', body)
    .replaceAll(`href="../${slug}/"`, `href="../${slug}/" aria-current="page"`);
  mkdirSync(`${output}/${slug}`);
  writeFileSync(`${output}/${slug}/index.html`, html);
}

// Keep the beta entry point useful until the full homepage ships.
writeFileSync(
  `${output}/index.html`,
  `<!doctype html>
<html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Daylight Saviour</title><meta http-equiv="refresh" content="0;url=help/">
<a href="help/">Daylight Saviour help</a></html>`,
);
