import assert from 'node:assert/strict';

const reasons={
  disabled:/deaktiviert/i,
  offline:/Zeitdienst.*nicht/i,
  too_soon:/mindestens einer Minute/i,
  too_late:/30 Tage/i,
  access_expires:/Freigabe.*vor dem Versand ab/i
};

export function appointment(issue){
  const minute=60000;
  const lead=issue==='too_late'?31*24*60:issue==='too_soon'?-1:15;
  return {timezone:'Europe/Berlin',scheduledAt:new Date((Math.floor(Date.now()/minute)+lead)*minute).toISOString()};
}

// Test the production preview response and rendered controls together. Neither
// cancelling immediate publication nor returning to the queue may dispatch.
export async function checkBlockedSchedule(page,response,{issue,slot,postId,provider}){
  const data=await response.json();
  assert.equal(data.state,'review');
  assert.equal(data.provider,provider);
  assert.equal(data.canSchedule,false);
  assert.equal(data.scheduleIssue,issue);
  assert.equal(data.scheduledAt,slot.scheduledAt);
  assert.equal(data.timezone,slot.timezone);
  const time=page.locator('#slot time');
  await time.waitFor();
  assert.equal(await time.getAttribute('datetime'),slot.scheduledAt);
  const expected=await page.evaluate(({scheduledAt,timezone})=>new Intl.DateTimeFormat('de-DE',{
    day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:timezone,timeZoneName:'short'
  }).format(new Date(scheduledAt)),slot);
  assert.ok((await time.textContent()).includes(expected),provider+' must display '+expected);
  assert.ok((await page.locator('#slot').textContent()).includes(slot.timezone));
  const notice=page.locator('#unavailable'),schedule=page.locator('#schedule');
  assert.ok(await notice.isVisible());
  assert.match(await notice.textContent(),reasons[issue]);
  assert.ok(await schedule.isHidden());
  assert.ok(await schedule.isDisabled());
  const publish=page.locator('#publish'),confirm=page.locator('#publish-confirmation');
  assert.ok(await publish.isEnabled());
  assert.ok(!await publish.evaluate(button=>button.classList.contains('primary')));
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
  await fits();
  for(const escape of [false,true]){
    await publish.click();
    await confirm.waitFor();
    assert.match(await page.locator('#publish-confirm').textContent(),/jetzt veröffentlichen/i);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'publish-back');
    await fits();
    if(escape)await page.keyboard.press('Escape');
    else await page.locator('#publish-back').click();
    await confirm.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'publish');
    assert.ok(await page.locator('#review').isVisible());
    assert.ok(await notice.isVisible());
    assert.ok(await schedule.isDisabled());
  }
  const back=page.locator('#schedule-queue');
  assert.ok(await back.isVisible());
  assert.ok(await back.evaluate(link=>link.classList.contains('primary')));
  assert.equal(await back.getAttribute('href'),'/#queue?post='+postId);
  assert.match(await back.textContent(),/Zurück zum Beitrag/i);
  const origin=new URL(page.url()).origin;
  await back.click();
  await page.locator('#content [data-post-id="'+postId+'"]').waitFor();
  assert.equal(page.url(),origin+'/#queue');
  assert.equal(await page.locator('#queue-status').inputValue(),issue==='too_soon'?'past':'planned');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.postId),postId);
  assert.equal(page.context().pages().length,1);
  await fits();
}
