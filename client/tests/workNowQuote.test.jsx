import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RiderTyreQuote } from '../src/pages/WorkNow.jsx';

test('RiderTyreQuote renders Approve and Decline buttons for a pending tyre quotation', () => {
  const html = renderToStaticMarkup(
    <RiderTyreQuote
      job={{
        _id: 'job-1',
        serviceType: 'tyre',
        quoteStatus: 'pending',
        quoteAmount: 450,
        quoteNote: 'Call-out + puncture plug',
      }}
      busy={false}
      onRespond={() => {}}
    />,
  );

  assert.match(html, /R450\.00/);
  assert.match(html, /Call-out \+ puncture plug/);
  assert.match(html, /Approve quote/);
  assert.match(html, /Decline quote/);
});

test('RiderTyreQuote renders waiting, approved, and declined states without approve buttons', () => {
  const waitingHtml = renderToStaticMarkup(
    <RiderTyreQuote job={{ quoteStatus: 'not_submitted' }} busy={false} onRespond={() => {}} />,
  );
  assert.match(waitingHtml, /Waiting for the provider to send a price/i);
  assert.doesNotMatch(waitingHtml, /Approve quote/);

  const approvedHtml = renderToStaticMarkup(
    <RiderTyreQuote
      job={{ quoteStatus: 'approved', quoteAmount: 450 }}
      busy={false}
      onRespond={() => {}}
    />,
  );
  assert.match(approvedHtml, /Approved · R450\.00/);
  assert.doesNotMatch(approvedHtml, /Approve quote/);

  const declinedHtml = renderToStaticMarkup(
    <RiderTyreQuote
      job={{ quoteStatus: 'rejected', quoteAmount: 450 }}
      busy={false}
      onRespond={() => {}}
    />,
  );
  assert.match(declinedHtml, /Quote declined · R450\.00/);
  assert.doesNotMatch(declinedHtml, /Approve quote/);
});
