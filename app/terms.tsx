import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors } from '../src/theme';
import { ContactLink } from '../src/components/ContactLink';
import { DISCOGS_NOTICE } from '../src/components/DataCredits';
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

export default function TermsOfService() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Seo title="Terms of Service · Vinyly" description="The terms for using Vinyly, the vinyl record collection app." path="/terms" />
      <Text style={styles.appName}>Vinyly</Text>
      <Text style={styles.title}>Terms of Service</Text>
      <Text style={styles.updated}>Last updated: {LAST_UPDATED}</Text>

      <Body>
        By using Vinyly, you agree to these terms. Please read them carefully.
      </Body>

      <Section title="Use of Vinyly">
        <Body>Vinyly is a vinyl record collection app. You may use it to:</Body>
        <Bullet>Catalog your record collection and keep a wish list</Bullet>
        <Bullet>Look up album details, covers and tracklists (from Discogs and MusicBrainz)</Bullet>
        <Bullet>Share your collection with the people in your group</Bullet>
        <Bullet>Share a public link to your collection, if you choose to</Bullet>
      </Section>

      <Section title="Your Account">
        <Body>
          You must be at least 13 years old and give a valid email address. You're responsible for keeping your password safe and for what happens in your account. Don't share your account or use someone else's.
        </Body>
      </Section>

      <Section title="Groups">
        <Bullet>Everyone in a group can see each other's collections and wish lists.</Bullet>
        <Bullet>Anyone in a group can invite people with the group's invite link, so only share it with people you'd like in the group. The group's owner can reset the link, remove people, or delete the group.</Bullet>
        <Bullet>You can be in one group at a time, and you can leave whenever you like.</Bullet>
        <Bullet>Leaving or being removed from a group never deletes your records.</Bullet>
      </Section>

      <Section title="Your Content">
        <Body>
          You own the collection data and photos you add. You give us a limited licence to store them and show them to you, your group, and anyone with your public link if you turn it on, only to provide Vinyly. Only upload photos you have the right to use.
        </Body>
      </Section>

      <Section title="Acceptable Use">
        <Body>You agree not to:</Body>
        <Bullet>Use Vinyly for anything unlawful, or to harass anyone</Bullet>
        <Bullet>Use offensive names for your collection or group</Bullet>
        <Bullet>Try to access other people's accounts or data, or get around the sign-in checks</Bullet>
        <Bullet>Scrape or bulk-download data, or overload the service with automated requests</Bullet>
      </Section>

      <Section title="Third-Party Services and Links">
        <Body>
          Vinyly relies on Supabase, Discogs, MusicBrainz, Cover Art Archive and Cloudflare, and their terms apply to those services. Links to Spotify and to stores (such as Easy Street Records, Amazon and Discogs) are for convenience only. We're not affiliated with them, don't earn anything from them, and aren't responsible for their content or purchases you make there. Album data from third parties may be incomplete or wrong.
        </Body>
      </Section>

      <Section title="Album Information and Cover Art">
        <Body>
          Album details (artists, titles, years, labels, genres and tracklists) come from Discogs and MusicBrainz, and cover images from Discogs and the Cover Art Archive, unless you add your own. Cover art belongs to the record labels, artists and photographers who own it; Vinyly shows it only to identify albums, and will remove an image at its rights holder’s request (email support@vinyly.ai).
        </Body>
        <Body>{DISCOGS_NOTICE}</Body>
      </Section>

      <Section title="Disclaimer of Warranties">
        <Body>
          Vinyly is provided "as is", without warranties of any kind. We don't promise it will always be available or error-free. Export a backup (Settings → Export to CSV) if your list matters to you.
        </Body>
      </Section>

      <Section title="Limitation of Liability">
        <Body>
          To the fullest extent permitted by law, Vinyly is not liable for any indirect, incidental or consequential damages from using it, including loss of data.
        </Body>
      </Section>

      <Section title="Changes to the Service and These Terms">
        <Body>
          We may change or discontinue features, and update these terms, at any time. We'll change the date at the top when we do. Continuing to use Vinyly means you accept the updated terms.
        </Body>
      </Section>

      <Section title="Termination">
        <Body>
          You can delete your account at any time (Settings → Delete My Account). We may suspend or delete accounts that break these terms.
        </Body>
      </Section>

      <Section title="Contact Us">
        <Text style={styles.body}>
          Questions about these terms, or a request to remove something? Email <ContactLink />.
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
