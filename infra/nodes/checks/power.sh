echo "hostname: $(hostname)"
echo "model: $(tr -d '\0' < /proc/device-tree/model)"
echo "uptime: $(uptime -p)"
vcgencmd get_throttled
vcgencmd pmic_read_adc EXT5V_V
printf "negotiated_max_mA: "; od -An -tu4 --endian=big /proc/device-tree/chosen/power/max_current 2>/dev/null || echo unknown
echo "--- kernel voltage messages this boot:"
journalctl -k -b --no-pager 2>/dev/null | grep -i voltage | tail -5 || true
echo "--- previous boots:"
journalctl --list-boots --no-pager 2>/dev/null | tail -5 || true
