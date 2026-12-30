import { migrate } from '@/core/db/migrations';
import { continueReading, deleteArticle, moveArticle, searchArticles } from '@/core/db/library';
import { readSummary } from '@/core/db/queries';
import { openTestDb } from './database';

let fixture: ReturnType<typeof openTestDb>;
beforeEach(async () => {
  fixture = openTestDb();
  await migrate(fixture.db);
  fixture.sql.exec(`
    INSERT INTO articles(id,title,author,canonical_url,html,plain_text,saved_at,folder,progress,reading_offset,last_read_at)
    VALUES
      ('a','Стара карта','Éva Lau','https://story.example.org/post','','',2,'inbox',0.5,421,50),
      ('b','Another story',NULL,NULL,'','A short piece.',3,'inbox',0,0,85),
      ('c','A walk',NULL,NULL,'','A short piece.',1,'later',0.4,110,60),
      ('d','Map',NULL,NULL,'','A short piece.',4,'archive',0.9,610,90),
      ('e','Finished',NULL,NULL,'','A short piece.',5,'inbox',1,710,80);
    INSERT INTO images(article_id,position,source_url,filename) VALUES('a',0,'https://example.org/a','cover.png');
    INSERT INTO words(id,language,lemma) VALUES ('map','uk','карта');
    INSERT INTO occurrences(id,article_id,word_id,surface,sentence,translation,created_at)
      VALUES ('o','a','map','карта','Стара карта.','map',1);
  `);
  await fixture.db.runAsync(
    "UPDATE articles SET plain_text=? WHERE id='a'",
    'First paragraph. '.repeat(60) + 'Український текст. Water [*?] 90%_ 東京',
  );
});
afterEach(() => fixture.sql.close());

test('search includes deep article content, authors, sites, mixed case and literal wildcards', async () => {
  const { db } = fixture;
  for (const search of [
    'стара КАРТА',
    'éva',
    'STORY.EXAMPLE',
    ' УКРАЇНСЬКИЙ текст ',
    'water',
    '[*?]',
    '90%_',
    '東京',
    '*',
    '?',
    '%',
    '_',
  ]) {
    const cards = await searchArticles(db, 'inbox', search);
    expect(cards.map(({ id }) => id)).toEqual(['a']);
    expect(cards[0]).toMatchObject({ thumbnail: 'cover.png', reading_offset: 421 });
    expect(cards[0]).not.toHaveProperty('plain_text');
  }
  expect(await searchArticles(db, 'inbox', "' OR 1=1 --")).toEqual([]);
  expect((await searchArticles(db, 'inbox', 'short')).map(({ id }) => id)).toEqual(['e', 'b']);
  expect((await searchArticles(db, 'later', 'short')).map(({ id }) => id)).toEqual(['c']);
  expect((await searchArticles(db, 'inbox', '   ')).map(({ id }) => id)).toEqual(['e', 'b', 'a']);
});

test('continue reading follows the latest active position, skipping finished, archived and top-of-page items', async () => {
  const { db } = fixture;
  expect(await continueReading(db)).toMatchObject([{ id: 'c', progress: 0.4 }]);
  await moveArticle(db, 'c', 'archive');
  expect(await continueReading(db)).toMatchObject([{ id: 'a', progress: 0.5 }]);
  await moveArticle(db, 'a', 'later');
  expect(await searchArticles(db, 'later', '')).toMatchObject([
    { id: 'a', progress: 0.5, reading_offset: 421 },
  ]);
  await deleteArticle(db, 'a');
  expect(await continueReading(db)).toEqual([]);
  await expect(moveArticle(db, 'a', 'inbox')).rejects.toThrow();
});

test('deletion detaches saved sentences and returns only the removed images after commit', async () => {
  const { db, sql } = fixture;
  expect(await deleteArticle(db, 'a')).toEqual([
    { position: 0, source_url: 'https://example.org/a', filename: 'cover.png' },
  ]);
  expect(sql.prepare('SELECT * FROM images').all()).toEqual([]);
  expect(
    sql.prepare('SELECT article_id,word_id,sentence,translation FROM occurrences').get(),
  ).toEqual({
    article_id: null,
    word_id: 'map',
    sentence: 'Стара карта.',
    translation: 'map',
  });
  expect(await readSummary(db)).toMatchObject({ inbox: 2, later: 1, archive: 1, vocabulary: 1 });
  await expect(deleteArticle(db, 'a')).rejects.toThrow();
});
