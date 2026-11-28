import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from '../lib/supabase';

const INSTALLATION_KEY = 'dj-caspian-installation-id';
function installationId() {
  let id = localStorage.getItem(INSTALLATION_KEY);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(INSTALLATION_KEY, id); }
  return id;
}

export function NativePushRegistration() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
    let active = true;
    const listeners: Array<{ remove: () => Promise<void> }> = [];
    const setup = async () => {
      try {
        const registration = await PushNotifications.addListener('registration', async ({ value }) => {
          if (!active || !value || value.length < 20) return;
          const { error } = await supabase.from('device_push_tokens').insert({
            installation_id: installationId(), fcm_token: value, platform: 'android',
          });
          if (error && !/duplicate key|unique constraint/i.test(error.message)) {
            console.warn('[DJ Caspian] Could not register FCM token:', error.message);
          }
        });
        listeners.push(registration);
        const received = await PushNotifications.addListener('pushNotificationReceived', () => {
          window.dispatchEvent(new Event('dj-caspian-refresh-live-data'));
        });
        listeners.push(received);
        const action = await PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
          const rawUrl = event.notification.data?.url;
          if (typeof rawUrl === 'string' && rawUrl.startsWith('/')) window.location.assign(rawUrl);
          window.dispatchEvent(new Event('dj-caspian-refresh-live-data'));
        });
        listeners.push(action);
        let permission = await PushNotifications.checkPermissions();
        if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
          permission = await PushNotifications.requestPermissions();
        }
        if (permission.receive === 'granted') await PushNotifications.register();
      } catch (error) {
        console.warn('[DJ Caspian] Native push registration unavailable:', error);
      }
    };
    void setup();
    return () => { active = false; listeners.forEach((listener) => { void listener.remove(); }); };
  }, []);
  return null;
}
