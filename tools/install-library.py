#!/usr/bin/env python3
"""Install a generated custom tracker LittleFS image, only after verified backup.
Requires classic ESP32, esptool 4.8.1, the original 4 MiB tracker partition table.
No operation until the operator runs this script with a serial port.
"""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

START, END = 0x291000, 0x400000
ROOT = Path(__file__).resolve().parent.parent
TABLE = (ROOT / "esp32/boot/partitions.bin").read_bytes()

def digest(data):
    return hashlib.sha256(data).hexdigest()

def check_backup(backup, next_image, previous=None):
    if len(backup) != END or backup[0x8000:0x8000+len(TABLE)] != TABLE:
        raise ValueError("Board does not have the exact 4 MiB tracker partition table; no write permitted.")
    if len(next_image) != END-START:
        raise ValueError("Library image size differs from the verified partition.")
    if next_image[8:16] != b"littlefs" and next_image[4096+8:4096+16] != b"littlefs":
        raise ValueError("Not a supported LittleFS image.")
    old = backup[START:END]
    if old == next_image:
        return False
    if old != bytes([255]) * len(old) and (previous is None or old != previous):
        raise ValueError("Partition is not blank, and is not an exact previously generated image. Preserving all existing files.")
    return True

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port",required=True)
    p.add_argument("--image",required=True,type=Path)
    p.add_argument("--backup",required=True,type=Path,help="New full-chip backup file; never overwritten.")
    p.add_argument("--previous",type=Path,help="Exact previously installed image; only required for replacing a known library.")
    p.add_argument("--write",action="store_true",help="Without this, reads/backups/checks only; no write.")
    args=p.parse_args()
    if args.backup.exists():raise ValueError("Backup path exists; choose a new name.")
    image=args.image.read_bytes()
    previous=args.previous.read_bytes() if args.previous else None
    if len(image)!=END-START:raise ValueError("Incorrect image length.")
    def run(*cmd):
        result=subprocess.run([sys.executable,"-m","esptool","--chip","esp32","--port",args.port,"--baud","115200",*cmd],check=True,text=True,capture_output=True)
        print(result.stdout)
        return result.stdout
    def identity():
        out=run("read_mac")
        mac=re.search(r"MAC:\s*([0-9a-f:]{17})",out,re.I)
        if not mac:raise ValueError("Cannot verify classic ESP32 identity.")
        return mac.group(1).lower()
    def capacity():
        out=run("flash_id")
        if not re.search(r"Detected flash size:\s*4MB\b",out,re.I):
            raise ValueError("Physical flash size not verified as 4 MB.")
    with tempfile.TemporaryDirectory() as tmp:
        temp=Path(tmp)/"full.bin"
        mac=identity();capacity();run("read_flash","0x0",hex(END),str(temp))
        before=temp.read_bytes()
        if len(before)!=END:raise ValueError("Incomplete backup.")
        # Exclusive write and fsync before allowing the separate flash confirmation.
        with args.backup.open("xb") as f:
            f.write(before);f.flush();os.fsync(f.fileno())
        if args.backup.read_bytes()!=before:raise ValueError("Backup verification failed.")
        print("Backup SHA-256:",digest(before))
        needed=check_backup(before,image,previous)
        if not needed:print("Already identical. No write.");return
        if not args.write:print("Verified backup and partition; dry run only.");return
        print("Only the existing data partition 0x291000..0x3fffff will be replaced.")
        if input("Type REPLACE TRACKER SONGS to proceed: ")!="REPLACE TRACKER SONGS":
            print("Cancelled; backup preserved.");return
        # Re-check the same physical device and all flash bytes after prompt.
        if identity()!=mac:raise ValueError("Connected board changed; aborting.")
        capacity();run("read_flash","0x0",hex(END),str(temp))
        if temp.read_bytes()!=before:raise ValueError("Flash changed after backup; aborting.")
        img=Path(tmp)/"library.bin";img.write_bytes(image)
        run("write_flash",hex(START),str(img))
        report=Path(tmp)/"after.bin";run("read_flash","0x0",hex(END),str(report))
        after=report.read_bytes()
        if identity()!=mac or len(after)!=END or after[:START]!=before[:START] or after[START:END]!=image:
            raise ValueError("Readback mismatch. Backup preserved; stop and investigate.")
        print("Readback verified; all bytes outside the library unchanged. Library SHA-256:",digest(image))
if __name__=="__main__":
    try:main()
    except (OSError,ValueError,subprocess.CalledProcessError) as e:
        print("Stopped:",e,file=sys.stderr);sys.exit(1)
