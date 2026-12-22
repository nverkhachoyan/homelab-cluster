# Cluster resource mappings let VMs reference host PCI devices by name. The API
# token can attach mapped devices; raw PCI IDs on a VM require root@pam.
#
# The token needs PVEMappingAdmin on /mapping/pci to manage these:
#   pveum acl modify /mapping/pci --roles PVEMappingAdmin --tokens "root@pam!tofu" --propagate 1
resource "proxmox_hardware_mapping_pci" "igpu" {
  name             = "igpu"
  comment          = "Intel HD Graphics 530 iGPU, split into GVT-g virtual GPUs"
  mediated_devices = true

  # Only zeus has GVT-g enabled (proxmox/ansible gvt_hosts group).
  map = [
    {
      node         = "zeus"
      path         = "0000:00:02.0"
      id           = "8086:1912"
      subsystem_id = "103c:829a"
      iommu_group  = 0
    },
  ]
}

# poseidon hands its whole iGPU to the Frigate VM (video decoding and object
# detection). The node itself then has no display, so AMT KVM shows nothing
# while that VM runs; AMT power control still works.
resource "proxmox_hardware_mapping_pci" "igpu_poseidon" {
  name    = "igpu-poseidon"
  comment = "Intel HD Graphics 530 iGPU, passed through whole to Frigate"

  map = [
    {
      node         = "poseidon"
      path         = "0000:00:02.0"
      id           = "8086:1912"
      subsystem_id = "103c:829a"
      iommu_group  = 0
    },
  ]
}
