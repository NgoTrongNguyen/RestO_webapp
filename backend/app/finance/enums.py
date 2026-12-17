from enum import StrEnum


class WorkShift(StrEnum):
    MORNING = "buoi_sang"
    AFTERNOON = "buoi_chieu"
    EVENING = "buoi_toi"
    ALL_DAY = "ca_ngay"
