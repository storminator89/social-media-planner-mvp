import {openResults} from './outcomes.js';
import {morningHome} from './morning.js';
import {showRadarHome} from './content-radar.js';
import {showWeeklyHome} from './ai-weekly.js';

// Each mount has its own holder. Ignore an older response after navigating
// away, including a return to home with a freshly rendered holder.
export function mountHomeReviews(
  {$, state, zone, channel},
  {entry, notify, openEditorialPlan, showCampaigns, getState, getZone, isHome, setup}
) {
  const holder = $('#weekly-home');
  const isActive = () => isHome() && holder?.isConnected;
  const radarRoot = $('#radar-home');
  const radarAccess = {
    notify,
    zone,
    results: changed => openResults({posts: getState().posts, zone: getZone(), changed})
  };
  const morning = morningHome($('#morning-home'), {
    reloadReviews: () => {
      if (!isActive()) return;
      void showRadarHome(radarRoot, openEditorialPlan, showCampaigns, {
        ...radarAccess,
        morning,
        entry: {morning: true}
      });
      void showWeeklyHome(holder, openEditorialPlan, true);
    },
    zone,
    channels: state.channels,
    channel,
    open: openEditorialPlan,
    notify,
    entry: entry?.morning,
    setup,
    radar: () => radarRoot?.querySelector('[data-radar-settings]')?.click(),
    releases: () => radarRoot?.querySelector('[data-radar-releases]')?.click()
  });

  void showRadarHome(radarRoot, openEditorialPlan, showCampaigns, {...radarAccess, entry, morning}).then(() => {
    if (isActive()) void showWeeklyHome(holder, openEditorialPlan, !!entry);
  });

  return morning;
}
