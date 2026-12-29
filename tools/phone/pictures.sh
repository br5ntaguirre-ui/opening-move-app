# Small copies of the pictures, printed into the log.
for f in shots/*.png; do sips -Z 560 -s format jpeg -s formatOptions 55 "$f" --out /tmp/p.jpg >/dev/null 2>&1; echo "IMG $(basename "$f" .png) $(base64 -i /tmp/p.jpg | tr -d '\n')"; done
