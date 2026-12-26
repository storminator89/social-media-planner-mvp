import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportFilters, reportQuery} from '../../public/report-navigation.js';

test('a visit to comments preserves the selected channel, period and report type', () => {
  for (const provider of ['facebook', 'instagram']) {
    for (const days of ['7', '30', '90']) {
      for (const mode of ['metrics', 'history']) {
        const picked = {provider, days, mode};
        const inbox = reportFilters(reportQuery(picked));
        assert.deepEqual(reportFilters(reportQuery(inbox)), picked);
        assert.deepEqual(reportFilters(reportQuery({...inbox, provider: 'instagram'})), {...picked, provider: 'instagram'});
      }
    }
  }
});

test('links use no arbitrary query data or unsupported inbox networks', () => {
  const report = reportFilters('?provider=x&days=999&mode=anything&redirect=other');
  assert.deepEqual(report, {provider:'',days:'30',mode:'metrics'});
  assert.equal(reportQuery(report), '');
  assert.equal(reportQuery({provider:'linkedin',days:'90',mode:'metrics'}), '?days=90');
  assert.equal(reportQuery({...report, provider:'facebook'}), '?provider=facebook');
  assert.equal(reportQuery({provider:'facebook&token=test', days:'07', mode:'history&x=y'}), '');
});
