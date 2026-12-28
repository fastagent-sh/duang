/**
 * A device key is a team key that a person approved a device for. It is verified as any team key
 * is, and then held to what makes it a person's: it stands only while the person is in the team and
 * may sign in.
 */
export interface DeviceKeys {
  /**
   * Whether a key that was verified may be used. True for a key that is no device's; false for a
   * device key whose person has left the team or is banned.
   */
  stands(keyId: string): Promise<boolean>;
  /**
   * Revokes a device key, as its device does when its person signs it out. False when the key is
   * not one a device was given, which a team key is not allowed to do to itself: only a person
   * revokes that.
   */
  revoke(keyId: string): Promise<boolean>;
}

/** The one thing of Better Auth that making a key needs. */
export interface KeyMaker {
  api: {
    createApiKey(input: {
      body: {
        configId: string;
        organizationId: string;
        name: string;
        userId: string;
      };
    }): Promise<{ id: string; key: string }>;
  };
}

export interface DeviceKeyApproval {
  readonly userId: string;
  readonly teamId: string;
  readonly label: string;
}

export interface IssuedDeviceKey {
  readonly keyId: string;
  readonly secret: string;
  readonly teamName: string;
}
