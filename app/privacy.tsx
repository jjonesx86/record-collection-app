import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../src/theme';
import { ContactLink } from '../src/components/ContactLink';
import { Seo } from '../src/components/Seo';

const LAST_UPDATED = 'December 1, 2026';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function Body({ children }: { children: string }) {
  return <Text style={styles.body}>{children}</Text>;
}

function Bullet({ children }: { children: string }) {
  return (
    <View style={styles.bulletRow}>
      <Text style={styles.bulletDot}>•</Text>
      <Text style={styles.bulletText}>{children}</Text>
    </View>
  );
}

export default function PrivacyPolicy() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Seo title="Privacy Policy · Vinyly" description="What Vinyly collects, who can see your record collection, and how to delete your account." path="/privacy" />
      <Text style={styles.appName}>Vinyly</Text>
      <Text style={styles.title}>Privacy Policy</Text>
      <Text style={styles.updated}>Last updated: {LAST_UPDATED}</Text>

      <Body>
        Vinyly is a vinyl record collection app for you and the people you choose: your family and friends. This policy explains what we collect, who can see it, and your choices.
      </Body>

      <Section title="Information We Collect">
        <Body>When you create an account and use Vinyly, we store:</Body>
        <Bullet>Your email address and password (the password is stored only as a secure hash)</Bullet>
        <Bullet>Your collection name and an optional profile photo</Bullet>
        <Bullet>Your records and wish list: artist, album, genre, year, label, tracklists and album covers (including any cover photos you take yourself)</Bullet>
        <Bullet>Which group you belong to, and when you joined it</Bullet>
        <Bullet>Your public link name, if you turn on a public link</Bullet>
      </Section>

      <Section title="Who Can See Your Collection">
        <Bullet>You.</Bullet>
        <Bullet>The people in your group. Everyone in a group can see each other's collections and wish lists. You can leave a group at any time, and a group's owner can remove people.</Bullet>
        <Bullet>Anyone with your public link, but only if you turn it on (Settings → Public link). You can turn it off at any time.</Bullet>
        <Body>Nobody else can see your collection. Groups cannot be browsed or searched.</Body>
      </Section>

      <Section title="How We Use Your Information">
        <Bullet>To run your account and keep it secure</Bullet>
        <Bullet>To store your collection and show it to you, your group, and visitors to your public link if you have one</Bullet>
        <Bullet>To fill in missing album details and covers automatically</Bullet>
        <Bullet>To send account emails, such as confirming your address or resetting your password</Bullet>
        <Bullet>We do not sell your personal information, and we do not use it for advertising</Bullet>
      </Section>

      <Section title="Camera and Photos">
        <Body>
          The barcode scanner uses your camera inside your browser; camera images are not uploaded or stored. Photos are uploaded only when you choose them, as a profile photo or as an album cover.
        </Body>
      </Section>

      <Section title="Third-Party Services">
        <Bullet>Supabase: database, sign-in and file storage. Your data is stored on Supabase-managed servers.</Bullet>
        <Bullet>Discogs, MusicBrainz and Cover Art Archive: album details, covers and tracklists. Your searches and scanned barcodes are sent to them.</Bullet>
        <Bullet>Cloudflare Turnstile: a check on the sign-up page that tells people from bots.</Bullet>
        <Bullet>An email delivery service, for account emails.</Bullet>
        <Body>
          Links to Spotify and to stores (such as Easy Street Records, Amazon and Discogs) take you to those sites, and their own privacy policies apply there. We don't get paid for those links.
        </Body>
      </Section>

      <Section title="Data Storage and Security">
        <Body>
          Your data is encrypted in transit and at rest. Your browser also keeps a copy of your collection and shopping list on your device so the app opens quickly (and offline). Signing out clears it. We keep your data for as long as your account exists.
        </Body>
      </Section>

      <Section title="Your Rights and Choices">
        <Bullet>Export your collection at any time: Settings → Export to CSV (backup)</Bullet>
        <Bullet>Correct your details in Settings</Bullet>
        <Bullet>Leave your group, or turn your public link off, whenever you like</Bullet>
        <Bullet>Delete your account yourself: Settings → Delete My Account. This permanently removes your account, records, wish list, photos and covers right away.</Bullet>
      </Section>

      <Section title="Children's Privacy">
        <Body>
          Vinyly is not for children under 13. We do not knowingly collect personal information from children under 13. We will delete any account we learn belongs to a child under 13.
        </Body>
      </Section>

      <Section title="Changes to This Policy">
        <Body>
          We may update this policy from time to time and will change the date at the top when we do. Continuing to use Vinyly after a change means you accept the updated policy.
        </Body>
      </Section>

      <Section title="Contact Us">
        <Text style={styles.body}>
          Questions about your privacy or your data? Email <ContactLink />.
        </Text>
      </Section>


      <View style={styles.footer}>
        <Text style={styles.footerText}>© 2026 Vinyly. All rights reserved.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    padding: 24,
    paddingBottom: 60,
  },
  appName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 6,
  },
  updated: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 24,
  },
  section: {
    marginTop: 28,
    gap: 10,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 4,
  },
  body: {
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 24,
  },
  bulletRow: {
    flexDirection: 'row',
    gap: 8,
    paddingLeft: 4,
  },
  bulletDot: {
    fontSize: 15,
    color: colors.accent,
    lineHeight: 24,
  },
  bulletText: {
    fontSize: 15,
    color: colors.textSecondary,
    lineHeight: 24,
    flex: 1,
  },
  footer: {
    marginTop: 48,
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
