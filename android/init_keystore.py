"""Create a persistent Cinder Axiom release signing identity without Git secrets."""
import argparse
import getpass
import os
from pathlib import Path
import subprocess

DEFAULT_KEY = Path(__file__).resolve().parents[1] / ".android-signing" / "cinder-axiom-release.jks"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--keystore", type=Path, default=DEFAULT_KEY)
    args = parser.parse_args()
    if args.keystore.exists():
        raise SystemExit("Keystore already exists; reuse it. No file was overwritten.")
    passphrase = os.getenv("CINDER_ANDROID_KS_PASS") or getpass.getpass("Release passphrase: ")
    if len(passphrase) < 12:
        raise SystemExit("Use a release passphrase at least 12 characters long.")
    if not os.getenv("CINDER_ANDROID_KS_PASS") and passphrase != getpass.getpass("Confirm passphrase: "):
        raise SystemExit("Passphrases do not match.")
    args.keystore.parent.mkdir(mode=0o700, exist_ok=True, parents=True)
    if os.name != "nt":
        os.umask(0o077)
    env = dict(os.environ, CINDER_ANDROID_KS_PASS=passphrase)
    subprocess.run([
        "keytool", "-genkeypair", "-storetype", "PKCS12", "-keystore", str(args.keystore),
        "-storepass:env", "CINDER_ANDROID_KS_PASS", "-alias", "cinder-axiom-release",
        "-keyalg", "RSA", "-keysize", "3072", "-validity", "10000",
        "-dname", "CN=Cinder Axiom Release",
    ], env=env, check=True)
    print("Release key initialized. Back it up securely; never copy it into a delivery or Git.")


if __name__ == "__main__":
    main()
