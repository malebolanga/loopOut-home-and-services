import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { LAUNCH_FOCUS, CORE_CATEGORY_IDS, CORE_RECENT_SUBCATEGORIES } from '../src/config/launchFocus.js';
import SignUp from '../src/pages/SignUp.jsx';
import FooterDock from '../src/components/FooterDock.jsx';
import EmergencySOS from '../src/components/EmergencySOS.jsx';
import { AirbnbCard } from '../src/components/home/AirbnbCard.jsx';

if (!globalThis.localStorage) {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
}

const createTestStore = (currentUser = null) => ({
  getState: () => ({
    user: { currentUser, error: null, loading: false },
    frontend: { hideBottomNav: false, hideHeader: false },
  }),
  subscribe: () => () => {},
  dispatch: () => {},
});

test('launch focus limits Home primary categories to Gauteng & Limpopo core pillars', () => {
  assert.equal(LAUNCH_FOCUS.regionLabel, 'Gauteng & Limpopo');
  assert.deepEqual(CORE_CATEGORY_IDS, ['Property', 'Helper', 'Shuttle', 'Lunch']);
  assert.ok(CORE_RECENT_SUBCATEGORIES.some((s) => s.id === 'property'));
  assert.ok(!CORE_RECENT_SUBCATEGORIES.some((s) => s.id === 'selling'));
});

test('SignUp step 1 renders accessible form fields and password guidance', () => {
  const html = renderToStaticMarkup(
    <Provider store={createTestStore(null)}>
      <MemoryRouter initialEntries={['/sign-up']}>
        <SignUp />
      </MemoryRouter>
    </Provider>
  );
  assert.match(html, /Username|Create account/i);
  assert.match(html, /type="email"/i);
  assert.match(html, /type="password"/i);
});

test('AirbnbCard renders accessible keyboard link, 44px favorite target, and legible price', () => {
  const html = renderToStaticMarkup(
    <Provider store={createTestStore(null)}>
      <MemoryRouter>
        <AirbnbCard
          type="property"
          item={{
            _id: '64f000000000000000000001',
            name: 'Hatfield Studio Room',
            address: 'Hatfield, Pretoria',
            regularPrice: 550,
            pricePeriod: 'night',
            type: 'over',
            rating: 4.9,
            imageUrls: ['https://example.com/studio.jpg'],
          }}
        />
      </MemoryRouter>
    </Provider>
  );
  assert.match(html, /role="link"/);
  assert.match(html, /tabindex="0"/i);
  assert.match(html, /aria-label="Open Hatfield Studio Room"/);
  assert.match(html, /min-h-\[44px\] min-w-\[44px\]/);
  assert.match(html, /R 550/);
});

test('FooterDock and EmergencySOS avoid floating overlap on phone viewports', () => {
  const footerHtml = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/']}>
      <FooterDock unreadCount={2} />
    </MemoryRouter>
  );
  assert.match(footerHtml, /aria-label="Primary navigation"/);
  assert.match(footerHtml, /min-w-\[56px\] min-h-\[48px\]/);

  const sosHtml = renderToStaticMarkup(
    <Provider store={createTestStore({ _id: 'prov1', offeringType: 'services' })}>
      <MemoryRouter initialEntries={['/']}>
        <EmergencySOS />
      </MemoryRouter>
    </Provider>
  );
  assert.match(sosHtml, /aria-label="Open service provider panic alert"/);
  assert.match(sosHtml, /left-3 md:bottom-6 md:left-6/);
});

test('Home Recent listings grid stays 2 columns cleanly without forcing 3 columns at md', async () => {
  const homePath = path.resolve(process.cwd(), 'src', 'pages', 'Home.jsx');
  const source = await fs.readFile(homePath, 'utf8');
  assert.match(source, /\['RecentAdded', 'Recent Added', 'Recent'\]\.includes\(activeTab\)[\s\S]*\? 'grid-cols-2'/);
  assert.match(source, /'grid-cols-2 md:grid-cols-2 xl:grid-cols-4'/);
});
