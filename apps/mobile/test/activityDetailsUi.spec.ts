import { readFileSync } from 'node:fs';
import path from 'node:path';

function readMobileFile(relPath: string): string {
  return readFileSync(path.resolve(__dirname, '../', relPath), 'utf8');
}

describe('Activity Details UI & navigation contract checks', () => {
  it('wires ActivityHistoryScreen cards to onOpenDetail with honest swim/gym/outdoor metadata', () => {
    const historySrc = readMobileFile('src/features/activity/screens/ActivityHistoryScreen.tsx');
    expect(historySrc).toContain('onOpenDetail: (activityId: string) => void');
    expect(historySrc).toContain('onPress={() => onOpenDetail(activity.id)}');
    expect(historySrc).toContain('chevronRight');
    expect(historySrc).toContain('formatActivityDuration');
    expect(historySrc).toContain('formatDistanceValue');
    expect(historySrc).toContain('poolLengthValue');
    expect(historySrc).not.toContain('mockActivities');
    expect(historySrc).not.toContain('fake');
  });

  it('loads persisted details in ActivityDetailScreen and handles loading, error, retry, and missing states', () => {
    const detailSrc = readMobileFile('src/features/activity/screens/ActivityDetailScreen.tsx');
    expect(detailSrc).toContain('loadActivityDetail(activityId)');
    expect(detailSrc).toContain('LoadingState');
    expect(detailSrc).toContain('ErrorState');
    expect(detailSrc).toContain('onRetry');
    expect(detailSrc).toContain('EmptyState');
    expect(detailSrc).toContain('OutdoorDetailSection');
    expect(detailSrc).toContain('GymDetailSection');
    expect(detailSrc).toContain('SwimmingDetailSection');
    expect(detailSrc).not.toContain('route.params.activity');
  });

  it('does not import any map SDK or fabricate routes inside detail sections', () => {
    const sectionsSrc = readMobileFile('src/features/activity/components/ActivityDetailSections.tsx');
    expect(sectionsSrc).not.toContain('mapbox');
    expect(sectionsSrc).not.toContain('react-native-maps');
    expect(sectionsSrc).not.toContain('google-maps');
    expect(sectionsSrc).not.toContain('@rnmapbox');
    expect(sectionsSrc).toContain('MapAdapter pending (ADR-009)');
    expect(sectionsSrc).toContain('No route data');
    expect(sectionsSrc).toContain('Bodyweight');
    expect(sectionsSrc).toContain('s.weightUnit');
  });

  it('registers ActivityDetail in RootNavigator and passes onOpenDetail from ActivityHistory', () => {
    const navSrc = readMobileFile('src/navigation/RootNavigator.tsx');
    expect(navSrc).toContain('ActivityDetail');
    expect(navSrc).toContain('onOpenDetail={(activityId) =>');
    expect(navSrc).toContain("navigation.navigate('ActivityDetail', { activityId })");
  });
});
