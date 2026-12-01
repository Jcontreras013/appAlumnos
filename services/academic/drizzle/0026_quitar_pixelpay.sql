-- La configuración de PixelPay ya no sirve: cada centro vuelve a escribir su cuenta, ahora de Tilopay.
DELETE FROM "payment_settings";--> statement-breakpoint
ALTER TABLE "payment_settings" DROP COLUMN "endpoint";--> statement-breakpoint
ALTER TABLE "payment_settings" DROP COLUMN "key_id";--> statement-breakpoint
ALTER TABLE "payment_settings" DROP COLUMN "secret_encrypted";