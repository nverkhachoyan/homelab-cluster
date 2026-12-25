locals {
  appliance_vms = {
    # Camera recorder (NVR). The guest is configured by ansible/frigate.yml.
    frigate = {
      node_name  = "poseidon"
      vm_id      = 104
      name       = "frigate"
      tags       = ["frigate"]
      on_boot    = true
      started    = true
      bios       = "ovmf"
      machine    = "q35"
      boot_order = ["scsi0"]
      # The cloud image has no guest agent until Ansible installs it.
      agent = { enabled = true, wait_for_ip = { disabled = true } }
      cpu   = { cores = 4, sockets = 1, type = "host" }
      # No ballooning: PCI passthrough pins all guest memory.
      memory   = { dedicated = 4096 }
      efi_disk = { pre_enrolled_keys = false }
      disks = [
        # Downloaded to poseidon by hand and checked against Debian's SHA512SUMS;
        # the API token can't download images (needs Sys.Modify).
        { interface = "scsi0", size = 20, discard = "on", iothread = true, ssd = true, import_from = "local:import/debian-13-generic-amd64-20261217-2695.qcow2" },
        # Recordings. Sized so poseidon's 141 GB thin pool isn't overcommitted,
        # and left out of the nightly backups.
        { interface = "scsi1", size = 86, backup = false, discard = "on", iothread = true, ssd = true },
      ]
      network_devices = [
        { bridge = "vmbr0", firewall = true, mac_address = "BC:24:11:F4:16:A7", model = "virtio" },
      ]
      initialization = {
        ipv4         = { address = "dhcp" }
        user_account = { username = "nverk", keys = local.default_ssh_keys_with_comment }
      }
      operating_system = { type = "l26" }

      # Whole-iGPU passthrough for video decoding and OpenVINO detection.
      hostpci = [
        { device = "hostpci0", mapping = proxmox_hardware_mapping_pci.igpu_poseidon.name, pcie = true },
      ]
    }

    # Retired in favor of Mosquitto + Node-RED on k3s; kept powered off for now
    # as a fallback before deleting the VM.
    home_assistant = {
      node_name  = "apollo"
      vm_id      = 107
      name       = "home-assistant"
      tags       = ["homeassistant"]
      on_boot    = false
      started    = false
      bios       = "ovmf"
      machine    = "q35"
      boot_order = ["scsi0"]
      agent      = { enabled = true }
      cpu        = { cores = 4, sockets = 1, type = "host" }
      memory     = { dedicated = 8192 }
      efi_disk   = { pre_enrolled_keys = false }
      disks = [
        { interface = "scsi0", size = 64, discard = "on", iothread = true, ssd = true },
      ]
      network_devices = [
        { bridge = "vmbr0", firewall = true, mac_address = "BC:24:11:75:B6:4D", model = "virtio" },
        { bridge = proxmox_sdn_vnet.internal_lan.id, firewall = true, mac_address = "BC:24:11:CC:F3:0E", model = "virtio" },
      ]
      operating_system = { type = "l26" }
    }

    # Retired after moving to the UniFi Dream Router 7 and putting k3s-server-01
    # directly on vmbr0; kept powered off for now as a fallback before deleting.
    pfsense = {
      node_name  = "zeus"
      vm_id      = 110
      name       = "pfsense"
      tags       = ["gateway"]
      on_boot    = false
      started    = false
      bios       = "seabios"
      boot_order = ["ide0", "net0"]
      agent      = { enabled = true }
      cpu        = { cores = 2, sockets = 1, type = "host" }
      # pfSense uses ~0.5 GB; 4 GB leaves room for ZFS ARC and packages.
      # Proxmox always shows ~100% here: FreeBSD touches all RAM at boot and its
      # balloon driver doesn't report free memory, so Proxmox can only show the
      # host-side usage. Check real usage on the pfSense dashboard. The balloon
      # device (floating = dedicated) is harmless and never shrinks the guest.
      memory = { dedicated = 4096, floating = 4096 }
      disks = [
        { interface = "ide0", size = 16, discard = "on", iothread = false, ssd = true },
      ]
      network_devices = [
        { bridge = "vmbr0", firewall = true, mac_address = "BC:24:11:CB:25:50", model = "virtio" },
        { bridge = proxmox_sdn_vnet.internal_lan.id, firewall = true, mac_address = "BC:24:11:73:48:F4", model = "virtio", mtu = 1450 },
      ]
    }
  }
}
