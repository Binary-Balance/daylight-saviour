import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { schedule } from './site-weekends.mjs';

const output = 'dist/site';
const read = (name) => readFileSync('site/' + name, 'utf8');
const template = read('page.html')
  .replaceAll('{{wordmark}}', read('wordmark.html'))
  .replaceAll('{{links}}', read('navigation.html'));

rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
cpSync('site/assets', output + '/assets', { recursive: true });
for (const file of ['site.css', 'mornings.js'])
  copyFileSync('site/' + file, output + '/' + file);
copyFileSync('apps/mobile/assets/images/favicon.png', output + '/favicon.png');

function publishPage(slug, title, body) {
  const root = slug ? '../' : './';
  const page = template
    .replaceAll('{{root}}', root)
    .replaceAll('{{title}}', title)
    .replace('{{body}}', body);
  const directory = slug ? output + '/' + slug : output;
  mkdirSync(directory, { recursive: true });
  writeFileSync(directory + '/index.html', page);
}

// Keep all reading pages directly accessible.
const home = read('home.html').replace(
  '{{schedule}}',
  JSON.stringify(schedule).replaceAll('<', '\\u003c'),
);
publishPage('', 'Same alarm, different light', home);
const origin = process.env.ANDROID_BETA_API_ORIGIN;
let registration = '<p>Registrations are closed.</p>';
if (origin) {
  if (
    !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.azurewebsites\.net$/.test(origin)
  ) {
    throw new Error(
      'Expected an HTTPS Azure Functions origin for the Android beta',
    );
  }
  registration = read('registration.html').replace(
    '{{endpoint}}',
    origin + '/android-beta',
  );
  copyFileSync('site/android-beta.js', output + '/android-beta.js');
}
publishPage(
  'android-beta',
  'Android beta',
  read('android-beta.html').replace('{{registration}}', registration),
);

const pages = {
  help: 'Help',
  privacy: 'Privacy policy',
  methodology: 'How we check the time',
  acknowledgements: 'Acknowledgements',
};
for (const [slug, title] of Object.entries(pages)) {
  const article = read(slug + '.html');
  const contents = Array.from(
    article.matchAll(/<h2 id="([a-z-]+)">([^<]+)<\/h2>/g),
    ([, id, label]) => `<a href="#${id}">${label}</a>`,
  ).join('\n');
  publishPage(
    slug,
    title,
    read('reading.html')
      .replace('{{title}}', title)
      .replace('{{contents}}', contents)
      .replace('{{article}}', article),
  );
}
