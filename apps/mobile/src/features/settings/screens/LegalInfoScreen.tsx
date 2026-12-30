import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Icon, ScreenContainer, ScreenHeader } from '../../../components';
import { colors, componentDimensions, radii, spacing, typography } from '../../../theme/tokens';
import { useAppPreferences } from '../../preferences/PreferencesContext';

export type LegalDocumentType = 'terms' | 'privacy';

export interface LegalInfoScreenProps {
  document: LegalDocumentType;
  onBack: () => void;
}

/**
 * Honest in-app fallback for Terms of Service and Privacy Policy.
 * Approved external URLs are pending final legal review (`Q-17`), so this screen
 * intentionally avoids fabricated URLs or unapproved legal text.
 */
export function LegalInfoScreen({
  document,
  onBack,
}: LegalInfoScreenProps): React.JSX.Element {
  const { reduceMotion } = useAppPreferences();
  const isTerms = document === 'terms';
  const title = isTerms ? 'Terms of Service' : 'Privacy Policy';

  return (
    <ScreenContainer
      contentStyle={styles.scrollContent}
      edges={['top', 'bottom', 'left', 'right']}
      motif="none"
      reduceMotion={reduceMotion}
      scroll
      testID={`screen-legal-${document}`}
    >
      <ScreenHeader onBack={onBack} title={title} />

      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.iconWrap}>
            <Icon
              color={colors.brandPrimary}
              name={isTerms ? 'flag' : 'shield'}
              size={22}
            />
          </View>
          <Badge label="Pending legal review" tone="warning" />
        </View>

        <Text style={styles.title}>{title} link not yet configured</Text>
        <Text style={styles.body}>
          The official LuminaryForge Tech {title} URL is awaiting final legal sign-off
          and will be linked here once published.
        </Text>
        <Text style={styles.meta}>
          {isTerms
            ? 'Reference: Q-17 (Terms of Service publication).'
            : 'Reference: Q-17 (Privacy Policy publication). Your local activity data remains stored privately on this device and linked only to your verified account.'}
        </Text>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconWrap: {
    width: componentDimensions.iconBadgeMd,
    height: componentDimensions.iconBadgeMd,
    borderRadius: radii.sm,
    backgroundColor: colors.bgCanvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.cardTitle,
    color: colors.textPrimary,
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
  },
  meta: {
    ...typography.label,
    color: colors.textSecondary,
  },
});
