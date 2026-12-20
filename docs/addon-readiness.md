# Addon implementation and verification status

The addon registry currently implements catalog metadata, configuration validation, Super Admin approval, plan entitlement checks, tenant enable/disable state, and filtered public configuration. The backend addon unit tests cover those control-plane behaviors; they are not end-to-end tests of third-party integrations.

The public-site API returns approved, enabled, plan-allowed addon settings. The frontend currently consumes this state only to gate the WhatsApp share link; the other addon settings are not connected to working integrations. In particular:

- Google Analytics and AdSense have validated identifiers, but no tag/advertising script integration was found.
- WhatsApp sharing is a direct share link, now shown only when the public API confirms the addon is approved, enabled, and included in the tenant plan.
- Newsletter signup has a generic page-builder form that requires a manually configured external action URL; it is not connected to the newsletter addon configuration or a platform subscription API.
- Push Notifications stores a VAPID public key, but there is no service-worker subscription or notification delivery flow.
- Social Media, Reader Membership, SEO Pro, and Video Integration have registry settings, but no addon-specific public rendering or end-to-end integration was found.

Treat these as configuration/catalog entries, not production-ready integrations. Each needs its own provider setup, consent/privacy behavior where applicable, and end-to-end tests using test credentials before it is advertised as available.
