import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "./auth";
import { PrimaryButton } from "./components";
import { useI18n } from "./i18n";
import { getOrderVolume, isNewOrderSoundOn, loadChime } from "./sound";
import { colors, fonts, radius } from "./theme";

/** How often the alarm repeats while nobody has reacted. */
const RING_EVERY_MS = 20_000;

/**
 * The restaurant sign-in ended on its own (expired, or revoked by a password
 * change) — a counter tablet in that state looks normal but receives no
 * orders (owner, 2026-12-15: "they are missing orders"). So it says so in
 * red, over everything, and rings the alarm every 20 seconds (respecting the
 * board's sound switch) until someone signs in again or closes it.
 *
 * Shown only for a sign-out nobody chose: "Sign out" in the app never sets
 * `staffLapsed`.
 */
export function StaffLapsedAlert({
  onSignIn,
}: {
  onSignIn: () => void;
}): React.ReactElement | null {
  const { staffLapsed, staff, dismissStaffLapsed } = useAuth();
  const { t } = useI18n();
  const visible = staffLapsed && !staff;

  useEffect(() => {
    if (!visible) return;
    let stopped = false;
    let chime: ReturnType<typeof loadChime> | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    void (async () => {
      if (!(await isNewOrderSoundOn().catch(() => true))) return;
      const volume = await getOrderVolume().catch(() => 1);
      if (stopped) return;
      chime = loadChime("alarm", volume);
      chime.play();
      timer = setInterval(() => chime?.play(), RING_EVERY_MS);
    })();
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      chime?.release();
    };
  }, [visible]);

  if (!visible) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismissStaffLapsed}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <Text style={styles.title}>{t.staffLapsedTitle}</Text>
          <Text style={styles.body}>{t.staffLapsedBody}</Text>
          <PrimaryButton
            label={t.staffLapsedSignIn}
            tone="red"
            onPress={() => {
              dismissStaffLapsed();
              onSignIn();
            }}
          />
          <Pressable
            onPress={dismissStaffLapsed}
            accessibilityRole="button"
            style={styles.close}
            hitSlop={8}
          >
            <Text style={styles.closeText}>{t.staffLapsedClose}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(54, 10, 10, 0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: colors.cream,
    borderRadius: radius.lg,
    borderWidth: 4,
    borderColor: colors.danger,
    padding: 24,
    gap: 16,
  },
  title: { ...fonts.display, fontSize: 24, lineHeight: 30, color: colors.danger },
  body: { ...fonts.body, fontSize: 17, lineHeight: 24, color: colors.ink },
  close: { alignSelf: "center", minHeight: 44, justifyContent: "center", paddingHorizontal: 16 },
  closeText: { ...fonts.bodyBold, fontSize: 16, color: colors.inkSoft },
});
